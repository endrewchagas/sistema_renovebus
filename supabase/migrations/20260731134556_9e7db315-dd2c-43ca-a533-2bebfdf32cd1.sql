-- 1) UF do veículo
ALTER TABLE public.veiculos ADD COLUMN IF NOT EXISTS uf text;

-- 2) Unidades operacionais
CREATE TABLE IF NOT EXISTS public.unidades_operacionais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE,
  cidade text,
  uf text,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.unidades_operacionais TO authenticated;
GRANT ALL ON public.unidades_operacionais TO service_role;
ALTER TABLE public.unidades_operacionais ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "unidades_select" ON public.unidades_operacionais;
CREATE POLICY "unidades_select" ON public.unidades_operacionais
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
DROP POLICY IF EXISTS "unidades_admin" ON public.unidades_operacionais;
CREATE POLICY "unidades_admin" ON public.unidades_operacionais
  FOR ALL TO authenticated
  USING (public.tem_perfil(ARRAY['administrador']::app_perfil[]))
  WITH CHECK (public.tem_perfil(ARRAY['administrador']::app_perfil[]));
DROP TRIGGER IF EXISTS tg_unidades_touch ON public.unidades_operacionais;
CREATE TRIGGER tg_unidades_touch BEFORE UPDATE ON public.unidades_operacionais
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- 3) Capitais
CREATE TABLE IF NOT EXISTS public.capitais (
  uf text PRIMARY KEY,
  cidade text NOT NULL,
  latitude numeric,
  longitude numeric
);
GRANT SELECT ON public.capitais TO authenticated;
GRANT ALL ON public.capitais TO service_role;
ALTER TABLE public.capitais ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "capitais_select" ON public.capitais;
CREATE POLICY "capitais_select" ON public.capitais
  FOR SELECT TO authenticated USING (public.is_authenticated_active());

INSERT INTO public.capitais (uf, cidade, latitude, longitude) VALUES
  ('AC','Rio Branco',-9.97499,-67.8243),
  ('AL','Maceió',-9.66599,-35.7350),
  ('AP','Macapá',0.03889,-51.0664),
  ('AM','Manaus',-3.11903,-60.0217),
  ('BA','Salvador',-12.9777,-38.5016),
  ('CE','Fortaleza',-3.71722,-38.5433),
  ('DF','Brasília',-15.7939,-47.8828),
  ('ES','Vitória',-20.3155,-40.3128),
  ('GO','Goiânia',-16.6869,-49.2648),
  ('MA','São Luís',-2.53874,-44.2825),
  ('MT','Cuiabá',-15.6014,-56.0979),
  ('MS','Campo Grande',-20.4697,-54.6201),
  ('MG','Belo Horizonte',-19.9167,-43.9345),
  ('PA','Belém',-1.45502,-48.5024),
  ('PB','João Pessoa',-7.11509,-34.8641),
  ('PR','Curitiba',-25.4284,-49.2733),
  ('PE','Recife',-8.04756,-34.8770),
  ('PI','Teresina',-5.08921,-42.8016),
  ('RJ','Rio de Janeiro',-22.9068,-43.1729),
  ('RN','Natal',-5.79448,-35.2110),
  ('RS','Porto Alegre',-30.0346,-51.2177),
  ('RO','Porto Velho',-8.76194,-63.9004),
  ('RR','Boa Vista',2.81972,-60.6733),
  ('SC','Florianópolis',-27.5954,-48.5480),
  ('SP','São Paulo',-23.5505,-46.6333),
  ('SE','Aracaju',-10.9472,-37.0731),
  ('TO','Palmas',-10.1849,-48.3336)
ON CONFLICT (uf) DO UPDATE
  SET cidade = EXCLUDED.cidade,
      latitude = COALESCE(public.capitais.latitude, EXCLUDED.latitude),
      longitude = COALESCE(public.capitais.longitude, EXCLUDED.longitude);

-- 4) Distâncias informadas
CREATE TABLE IF NOT EXISTS public.distancias_override (
  uf_origem text NOT NULL,
  uf_destino text NOT NULL,
  km_rodoviario numeric NOT NULL CHECK (km_rodoviario >= 0),
  observacao text,
  atualizado_por uuid REFERENCES auth.users(id),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (uf_origem, uf_destino)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.distancias_override TO authenticated;
GRANT ALL ON public.distancias_override TO service_role;
ALTER TABLE public.distancias_override ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "dist_select" ON public.distancias_override;
CREATE POLICY "dist_select" ON public.distancias_override
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
DROP POLICY IF EXISTS "dist_admin" ON public.distancias_override;
CREATE POLICY "dist_admin" ON public.distancias_override
  FOR ALL TO authenticated
  USING (public.tem_perfil(ARRAY['administrador']::app_perfil[]))
  WITH CHECK (public.tem_perfil(ARRAY['administrador']::app_perfil[]));

-- 5) Parâmetros de logística (singleton)
CREATE TABLE IF NOT EXISTS public.config_logistica (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  preco_diesel_litro numeric,
  consumo_km_litro numeric,
  fator_rodoviario numeric,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.config_logistica TO authenticated;
GRANT ALL ON public.config_logistica TO service_role;
ALTER TABLE public.config_logistica ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "logistica_select" ON public.config_logistica;
CREATE POLICY "logistica_select" ON public.config_logistica
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
DROP POLICY IF EXISTS "logistica_admin" ON public.config_logistica;
CREATE POLICY "logistica_admin" ON public.config_logistica
  FOR ALL TO authenticated
  USING (public.tem_perfil(ARRAY['administrador']::app_perfil[]))
  WITH CHECK (public.tem_perfil(ARRAY['administrador']::app_perfil[]));
DROP TRIGGER IF EXISTS tg_config_logistica_touch ON public.config_logistica;
CREATE TRIGGER tg_config_logistica_touch BEFORE UPDATE ON public.config_logistica
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
INSERT INTO public.config_logistica (id) VALUES (true) ON CONFLICT (id) DO NOTHING;

-- 6) Cálculo de distância
CREATE OR REPLACE FUNCTION public.distancia_entrega(p_uf_origem text, p_uf_destino text)
RETURNS TABLE (km numeric, origem_dado text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  o text := upper(btrim(coalesce(p_uf_origem,'')));
  d text := upper(btrim(coalesce(p_uf_destino,'')));
  v_km numeric; v_fator numeric;
  la1 numeric; lo1 numeric; la2 numeric; lo2 numeric;
  reta numeric;
BEGIN
  IF o = '' OR d = '' THEN RETURN; END IF;

  SELECT km_rodoviario INTO v_km FROM public.distancias_override
   WHERE uf_origem = o AND uf_destino = d;
  IF v_km IS NOT NULL THEN
    RETURN QUERY SELECT round(v_km, 0), 'informado'::text; RETURN;
  END IF;

  IF o = d THEN
    RETURN QUERY SELECT 0::numeric, 'mesma UF'::text; RETURN;
  END IF;

  SELECT latitude, longitude INTO la1, lo1 FROM public.capitais WHERE uf = o;
  SELECT latitude, longitude INTO la2, lo2 FROM public.capitais WHERE uf = d;
  IF la1 IS NULL OR lo1 IS NULL OR la2 IS NULL OR lo2 IS NULL THEN
    RETURN QUERY SELECT NULL::numeric, 'sem coordenada'::text; RETURN;
  END IF;

  SELECT fator_rodoviario INTO v_fator FROM public.config_logistica WHERE id;
  IF v_fator IS NULL OR v_fator <= 0 THEN
    RETURN QUERY SELECT NULL::numeric, 'sem fator rodoviario'::text; RETURN;
  END IF;

  reta := 6371 * 2 * asin(sqrt(
      power(sin(radians(la2 - la1) / 2), 2) +
      cos(radians(la1)) * cos(radians(la2)) *
      power(sin(radians(lo2 - lo1) / 2), 2)
  ));

  RETURN QUERY SELECT round(reta * v_fator, 0), 'estimado'::text;
END $$;

REVOKE ALL ON FUNCTION public.distancia_entrega(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.distancia_entrega(text, text) TO authenticated;

-- 7) Aplicação retroativa da UF
CREATE OR REPLACE FUNCTION public.aplicar_uf_veiculos()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_n int := 0;
BEGIN
  IF NOT public.tem_perfil(ARRAY['administrador']::app_perfil[]) THEN
    RAISE EXCEPTION 'Apenas o Administrador pode aplicar a UF retroativamente.';
  END IF;

  WITH atualizados AS (
    UPDATE public.veiculos v
       SET uf = u.uf, updated_at = now()
      FROM public.unidades_operacionais u
     WHERE (v.uf IS NULL OR btrim(v.uf) = '')
       AND u.uf IS NOT NULL AND btrim(u.uf) <> ''
       AND upper(btrim(coalesce(v.filial, v.unidade, v.empresa, ''))) = upper(btrim(u.nome))
    RETURNING v.id
  )
  SELECT count(*) INTO v_n FROM atualizados;

  PERFORM public.auditar('sistema', gen_random_uuid(), 'uf_retroativa', 'veiculos', NULL, v_n::text);
  RETURN v_n;
END $$;

REVOKE ALL ON FUNCTION public.aplicar_uf_veiculos() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aplicar_uf_veiculos() TO authenticated;