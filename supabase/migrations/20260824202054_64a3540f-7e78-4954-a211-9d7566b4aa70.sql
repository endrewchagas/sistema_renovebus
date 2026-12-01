CREATE TABLE IF NOT EXISTS public.tipos_equipamento_embarcado (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE,
  descricao text,
  ativo boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 0,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tipos_equipamento_embarcado TO authenticated;
GRANT ALL ON public.tipos_equipamento_embarcado TO service_role;

ALTER TABLE public.tipos_equipamento_embarcado ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tipos_equipamento_embarcado_select ON public.tipos_equipamento_embarcado;
CREATE POLICY tipos_equipamento_embarcado_select ON public.tipos_equipamento_embarcado
  FOR SELECT TO authenticated USING (public.is_authenticated_active());

DROP POLICY IF EXISTS tipos_equipamento_embarcado_insert ON public.tipos_equipamento_embarcado;
CREATE POLICY tipos_equipamento_embarcado_insert ON public.tipos_equipamento_embarcado
  FOR INSERT TO authenticated WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS tipos_equipamento_embarcado_update ON public.tipos_equipamento_embarcado;
CREATE POLICY tipos_equipamento_embarcado_update ON public.tipos_equipamento_embarcado
  FOR UPDATE TO authenticated USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

DROP POLICY IF EXISTS tipos_equipamento_embarcado_delete ON public.tipos_equipamento_embarcado;
CREATE POLICY tipos_equipamento_embarcado_delete ON public.tipos_equipamento_embarcado
  FOR DELETE TO authenticated USING (public.is_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.tg_touch_atualizado_em() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.atualizado_em = now(); RETURN NEW; END; $$;

DROP TRIGGER IF EXISTS tipos_equipamento_embarcado_touch ON public.tipos_equipamento_embarcado;
CREATE TRIGGER tipos_equipamento_embarcado_touch BEFORE UPDATE ON public.tipos_equipamento_embarcado
FOR EACH ROW EXECUTE FUNCTION public.tg_touch_atualizado_em();

INSERT INTO public.tipos_equipamento_embarcado (nome, ordem) VALUES
  ('Rastreamento e telemetria', 1),
  ('Câmera de monitoramento', 2),
  ('Roteador de conectividade', 3),
  ('Validador de passagem', 4),
  ('Painel de itinerário', 5),
  ('Outro equipamento embarcado', 6)
ON CONFLICT (nome) DO NOTHING;