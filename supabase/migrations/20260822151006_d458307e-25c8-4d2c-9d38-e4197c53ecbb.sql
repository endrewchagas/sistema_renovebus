CREATE OR REPLACE FUNCTION public.pode_ver_dado_comercial()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.tem_perfil(ARRAY['comercial','gerente_comercial','diretoria','financeiro','administrador']::app_perfil[])
$$;

REVOKE ALL ON FUNCTION public.pode_ver_dado_comercial() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.pode_ver_dado_comercial() FROM anon;
GRANT EXECUTE ON FUNCTION public.pode_ver_dado_comercial() TO authenticated;

DROP POLICY IF EXISTS vc_select ON public.veiculo_comercial;
CREATE POLICY vc_select ON public.veiculo_comercial FOR SELECT TO authenticated USING (public.pode_ver_dado_comercial());

DROP POLICY IF EXISTS vf_select ON public.veiculo_financeiro;
CREATE POLICY vf_select ON public.veiculo_financeiro FOR SELECT TO authenticated USING (public.pode_ver_dado_comercial());

DROP POLICY IF EXISTS recebimentos_select ON public.recebimentos;
CREATE POLICY recebimentos_select ON public.recebimentos FOR SELECT TO authenticated USING (public.pode_ver_dado_comercial());

DROP POLICY IF EXISTS contrato_info_read ON public.chamado_contrato_info;
CREATE POLICY contrato_info_read ON public.chamado_contrato_info FOR SELECT TO authenticated USING (public.pode_ver_dado_comercial());

DROP POLICY IF EXISTS nf_info_read ON public.chamado_nf_info;
CREATE POLICY nf_info_read ON public.chamado_nf_info FOR SELECT TO authenticated USING (public.pode_ver_dado_comercial());