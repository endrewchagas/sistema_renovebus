
-- 1) ENUM app_area
DO $$ BEGIN
  CREATE TYPE public.app_area AS ENUM ('comercial','manutencao','admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2) profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  nome text,
  area public.app_area NOT NULL DEFAULT 'comercial',
  unidade text,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- 3) helper functions
CREATE OR REPLACE FUNCTION public.get_area(uid uuid)
RETURNS public.app_area
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT area FROM public.profiles WHERE id = uid AND ativo = true $$;

REVOKE ALL ON FUNCTION public.get_area(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_area(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.is_area_active(_areas public.app_area[])
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (
  SELECT 1 FROM public.profiles
  WHERE id = auth.uid() AND ativo = true AND area = ANY(_areas)
) $$;
REVOKE ALL ON FUNCTION public.is_area_active(public.app_area[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_area_active(public.app_area[]) TO authenticated;

-- profiles policies
DROP POLICY IF EXISTS "profiles self read" ON public.profiles;
CREATE POLICY "profiles self read" ON public.profiles
FOR SELECT TO authenticated
USING (id = auth.uid() OR public.is_area_active(ARRAY['admin']::public.app_area[]));

DROP POLICY IF EXISTS "profiles self update" ON public.profiles;
CREATE POLICY "profiles self update" ON public.profiles
FOR UPDATE TO authenticated
USING (id = auth.uid() OR public.is_area_active(ARRAY['admin']::public.app_area[]))
WITH CHECK (id = auth.uid() OR public.is_area_active(ARRAY['admin']::public.app_area[]));

DROP POLICY IF EXISTS "profiles admin insert" ON public.profiles;
CREATE POLICY "profiles admin insert" ON public.profiles
FOR INSERT TO authenticated
WITH CHECK (public.is_area_active(ARRAY['admin']::public.app_area[]));

-- 10) fix handle_new_user_role: create profile, no auto-admin
CREATE OR REPLACE FUNCTION public.handle_new_user_role()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, nome, area)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'nome', NEW.email), 'comercial')
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_role();

-- backfill profiles for existing users
INSERT INTO public.profiles (id, nome, area)
SELECT u.id, COALESCE(u.raw_user_meta_data->>'nome', u.email), 'comercial'
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- 4) pedidos
CREATE TABLE IF NOT EXISTS public.pedidos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero serial UNIQUE,
  prefixo text,
  placa text,
  modelo_chassi text,
  quilometragem integer,
  motivo text,
  prazo_desejado date,
  prioridade text CHECK (prioridade IN ('baixa','normal','alta')) DEFAULT 'normal',
  solicitante_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  responsavel_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  unidade text,
  status text NOT NULL DEFAULT 'RASCUNHO'
    CHECK (status IN ('RASCUNHO','SOLICITADO','EM_ANALISE','AGUARDANDO_INFO','LAUDO_EMITIDO','APROVADO','REPROVADO','CANCELADO')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pedidos TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE pedidos_numero_seq TO authenticated;
GRANT ALL ON public.pedidos TO service_role;
ALTER TABLE public.pedidos ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS pedidos_touch ON public.pedidos;
CREATE TRIGGER pedidos_touch BEFORE UPDATE ON public.pedidos
FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- 5) laudos.pedido_id
ALTER TABLE public.laudos ADD COLUMN IF NOT EXISTS pedido_id uuid REFERENCES public.pedidos(id) ON DELETE CASCADE;
-- backfill: create a placeholder pedido per existing laudo so we can enforce NOT NULL UNIQUE
DO $$
DECLARE r record; new_pid uuid;
BEGIN
  FOR r IN SELECT id, user_id, placa, prefixo, modelo_chassi FROM public.laudos WHERE pedido_id IS NULL LOOP
    INSERT INTO public.pedidos (prefixo, placa, modelo_chassi, solicitante_id, status)
    VALUES (r.prefixo, r.placa, r.modelo_chassi, r.user_id, 'LAUDO_EMITIDO')
    RETURNING id INTO new_pid;
    UPDATE public.laudos SET pedido_id = new_pid WHERE id = r.id;
  END LOOP;
END $$;
ALTER TABLE public.laudos ALTER COLUMN pedido_id SET NOT NULL;
DO $$ BEGIN
  ALTER TABLE public.laudos ADD CONSTRAINT laudos_pedido_id_key UNIQUE (pedido_id);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

-- laudos.user_id agora é apenas "criado por"
ALTER TABLE public.laudos ALTER COLUMN user_id DROP NOT NULL;

-- 6) pedido_eventos (audit trail, imutável)
CREATE TABLE IF NOT EXISTS public.pedido_eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES public.pedidos(id) ON DELETE CASCADE,
  de_status text,
  para_status text,
  autor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  comentario text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.pedido_eventos TO authenticated;
GRANT ALL ON public.pedido_eventos TO service_role;
ALTER TABLE public.pedido_eventos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "eventos read" ON public.pedido_eventos;
CREATE POLICY "eventos read" ON public.pedido_eventos
FOR SELECT TO authenticated
USING (public.is_area_active(ARRAY['comercial','manutencao','admin']::public.app_area[]));

DROP POLICY IF EXISTS "eventos insert" ON public.pedido_eventos;
CREATE POLICY "eventos insert" ON public.pedido_eventos
FOR INSERT TO authenticated
WITH CHECK (public.is_area_active(ARRAY['comercial','manutencao','admin']::public.app_area[]));

-- no update/delete policies => immutable

-- 7) Substituir policies antigas
-- laudos
DROP POLICY IF EXISTS "own laudos" ON public.laudos;
DROP POLICY IF EXISTS "Users manage own laudos" ON public.laudos;

CREATE POLICY "laudos read area" ON public.laudos
FOR SELECT TO authenticated
USING (public.is_area_active(ARRAY['comercial','manutencao','admin']::public.app_area[]));

CREATE POLICY "laudos write manutencao" ON public.laudos
FOR INSERT TO authenticated
WITH CHECK (
  public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.pedidos p WHERE p.id = laudos.pedido_id AND p.status IN ('SOLICITADO','EM_ANALISE'))
);

CREATE POLICY "laudos update manutencao" ON public.laudos
FOR UPDATE TO authenticated
USING (
  public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.pedidos p WHERE p.id = laudos.pedido_id AND p.status IN ('SOLICITADO','EM_ANALISE'))
)
WITH CHECK (
  public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.pedidos p WHERE p.id = laudos.pedido_id AND p.status IN ('SOLICITADO','EM_ANALISE'))
);

CREATE POLICY "laudos delete manutencao" ON public.laudos
FOR DELETE TO authenticated
USING (
  public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.pedidos p WHERE p.id = laudos.pedido_id AND p.status IN ('SOLICITADO','EM_ANALISE'))
);

-- laudo_itens / fotos / custos (via join)
DROP POLICY IF EXISTS "own itens" ON public.laudo_itens;
DROP POLICY IF EXISTS "own fotos" ON public.laudo_fotos;
DROP POLICY IF EXISTS "own custos" ON public.laudo_custos;

-- generic macro: read for any area; write for manutencao/admin with pedido in SOLICITADO/EM_ANALISE
CREATE POLICY "itens read" ON public.laudo_itens FOR SELECT TO authenticated
USING (public.is_area_active(ARRAY['comercial','manutencao','admin']::public.app_area[]));
CREATE POLICY "itens write" ON public.laudo_itens FOR INSERT TO authenticated
WITH CHECK (
  public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.laudos l JOIN public.pedidos p ON p.id = l.pedido_id
              WHERE l.id = laudo_itens.laudo_id AND p.status IN ('SOLICITADO','EM_ANALISE'))
);
CREATE POLICY "itens update" ON public.laudo_itens FOR UPDATE TO authenticated
USING (public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.laudos l JOIN public.pedidos p ON p.id = l.pedido_id
              WHERE l.id = laudo_itens.laudo_id AND p.status IN ('SOLICITADO','EM_ANALISE')))
WITH CHECK (public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.laudos l JOIN public.pedidos p ON p.id = l.pedido_id
              WHERE l.id = laudo_itens.laudo_id AND p.status IN ('SOLICITADO','EM_ANALISE')));
CREATE POLICY "itens delete" ON public.laudo_itens FOR DELETE TO authenticated
USING (public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.laudos l JOIN public.pedidos p ON p.id = l.pedido_id
              WHERE l.id = laudo_itens.laudo_id AND p.status IN ('SOLICITADO','EM_ANALISE')));

CREATE POLICY "fotos read" ON public.laudo_fotos FOR SELECT TO authenticated
USING (public.is_area_active(ARRAY['comercial','manutencao','admin']::public.app_area[]));
CREATE POLICY "fotos write" ON public.laudo_fotos FOR INSERT TO authenticated
WITH CHECK (public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.laudos l JOIN public.pedidos p ON p.id = l.pedido_id
              WHERE l.id = laudo_fotos.laudo_id AND p.status IN ('SOLICITADO','EM_ANALISE')));
CREATE POLICY "fotos update" ON public.laudo_fotos FOR UPDATE TO authenticated
USING (public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.laudos l JOIN public.pedidos p ON p.id = l.pedido_id
              WHERE l.id = laudo_fotos.laudo_id AND p.status IN ('SOLICITADO','EM_ANALISE')))
WITH CHECK (public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.laudos l JOIN public.pedidos p ON p.id = l.pedido_id
              WHERE l.id = laudo_fotos.laudo_id AND p.status IN ('SOLICITADO','EM_ANALISE')));
CREATE POLICY "fotos delete" ON public.laudo_fotos FOR DELETE TO authenticated
USING (public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.laudos l JOIN public.pedidos p ON p.id = l.pedido_id
              WHERE l.id = laudo_fotos.laudo_id AND p.status IN ('SOLICITADO','EM_ANALISE')));

CREATE POLICY "custos read" ON public.laudo_custos FOR SELECT TO authenticated
USING (public.is_area_active(ARRAY['comercial','manutencao','admin']::public.app_area[]));
CREATE POLICY "custos write" ON public.laudo_custos FOR INSERT TO authenticated
WITH CHECK (public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.laudos l JOIN public.pedidos p ON p.id = l.pedido_id
              WHERE l.id = laudo_custos.laudo_id AND p.status IN ('SOLICITADO','EM_ANALISE')));
CREATE POLICY "custos update" ON public.laudo_custos FOR UPDATE TO authenticated
USING (public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.laudos l JOIN public.pedidos p ON p.id = l.pedido_id
              WHERE l.id = laudo_custos.laudo_id AND p.status IN ('SOLICITADO','EM_ANALISE')))
WITH CHECK (public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.laudos l JOIN public.pedidos p ON p.id = l.pedido_id
              WHERE l.id = laudo_custos.laudo_id AND p.status IN ('SOLICITADO','EM_ANALISE')));
CREATE POLICY "custos delete" ON public.laudo_custos FOR DELETE TO authenticated
USING (public.is_area_active(ARRAY['manutencao','admin']::public.app_area[])
  AND EXISTS (SELECT 1 FROM public.laudos l JOIN public.pedidos p ON p.id = l.pedido_id
              WHERE l.id = laudo_custos.laudo_id AND p.status IN ('SOLICITADO','EM_ANALISE')));

-- pedidos policies
CREATE POLICY "pedidos read" ON public.pedidos FOR SELECT TO authenticated
USING (public.is_area_active(ARRAY['comercial','manutencao','admin']::public.app_area[]));

CREATE POLICY "pedidos insert" ON public.pedidos FOR INSERT TO authenticated
WITH CHECK (
  public.is_area_active(ARRAY['admin']::public.app_area[])
  OR (public.is_area_active(ARRAY['comercial']::public.app_area[]) AND status IN ('RASCUNHO','AGUARDANDO_INFO','LAUDO_EMITIDO'))
  OR (public.is_area_active(ARRAY['manutencao']::public.app_area[]) AND status IN ('SOLICITADO','EM_ANALISE'))
);

CREATE POLICY "pedidos update" ON public.pedidos FOR UPDATE TO authenticated
USING (
  public.is_area_active(ARRAY['admin']::public.app_area[])
  OR (public.is_area_active(ARRAY['comercial']::public.app_area[]) AND status IN ('RASCUNHO','AGUARDANDO_INFO','LAUDO_EMITIDO'))
  OR (public.is_area_active(ARRAY['manutencao']::public.app_area[]) AND status IN ('SOLICITADO','EM_ANALISE'))
)
WITH CHECK (
  public.is_area_active(ARRAY['admin']::public.app_area[])
  OR (public.is_area_active(ARRAY['comercial']::public.app_area[]) AND status IN ('RASCUNHO','AGUARDANDO_INFO','LAUDO_EMITIDO'))
  OR (public.is_area_active(ARRAY['manutencao']::public.app_area[]) AND status IN ('SOLICITADO','EM_ANALISE'))
);

CREATE POLICY "pedidos delete admin" ON public.pedidos FOR DELETE TO authenticated
USING (public.is_area_active(ARRAY['admin']::public.app_area[]));

-- 8) Storage policies for laudo-fotos bucket
DROP POLICY IF EXISTS "laudo-fotos read" ON storage.objects;
DROP POLICY IF EXISTS "laudo-fotos insert" ON storage.objects;
DROP POLICY IF EXISTS "laudo-fotos update" ON storage.objects;
DROP POLICY IF EXISTS "laudo-fotos delete" ON storage.objects;

CREATE POLICY "laudo-fotos read" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'laudo-fotos' AND public.is_area_active(ARRAY['comercial','manutencao','admin']::public.app_area[]));

CREATE POLICY "laudo-fotos insert" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'laudo-fotos' AND public.is_area_active(ARRAY['manutencao','admin']::public.app_area[]));

CREATE POLICY "laudo-fotos update" ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'laudo-fotos' AND public.is_area_active(ARRAY['manutencao','admin']::public.app_area[]))
WITH CHECK (bucket_id = 'laudo-fotos' AND public.is_area_active(ARRAY['manutencao','admin']::public.app_area[]));

CREATE POLICY "laudo-fotos delete" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'laudo-fotos' AND public.is_area_active(ARRAY['manutencao','admin']::public.app_area[]));

-- 9) Índices
CREATE INDEX IF NOT EXISTS idx_pedidos_status ON public.pedidos(status);
CREATE INDEX IF NOT EXISTS idx_pedidos_responsavel_id ON public.pedidos(responsavel_id);
CREATE INDEX IF NOT EXISTS idx_pedidos_solicitante_id ON public.pedidos(solicitante_id);
CREATE INDEX IF NOT EXISTS idx_laudos_pedido_id ON public.laudos(pedido_id);

-- profiles touch trigger
DROP TRIGGER IF EXISTS profiles_touch ON public.profiles;
CREATE TRIGGER profiles_touch BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
