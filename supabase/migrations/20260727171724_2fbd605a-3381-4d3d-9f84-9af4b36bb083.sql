-- 0) helpers ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.perfil_atual()
RETURNS app_perfil LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT perfil FROM public.profiles WHERE id = auth.uid() AND ativo = true
$$;

CREATE OR REPLACE FUNCTION public.tem_perfil(_perfis app_perfil[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND ativo = true AND perfil = ANY(_perfis)
  )
$$;

GRANT EXECUTE ON FUNCTION public.perfil_atual() TO authenticated;
GRANT EXECUTE ON FUNCTION public.tem_perfil(app_perfil[]) TO authenticated;

-- fix mutable search_path
ALTER FUNCTION public.perfil_to_area(app_perfil) SET search_path = public;
ALTER FUNCTION public.chamado_tipo_perfis(chamado_tipo) SET search_path = public;

-- 1) profiles -----------------------------------------------------------
DROP POLICY IF EXISTS "profiles self read" ON public.profiles;
DROP POLICY IF EXISTS "profiles self update" ON public.profiles;
DROP POLICY IF EXISTS "profiles admin insert" ON public.profiles;
DROP POLICY IF EXISTS "profiles admin escreve" ON public.profiles;

CREATE POLICY "profiles self read" ON public.profiles FOR SELECT TO authenticated
USING (id = auth.uid() OR public.tem_perfil(ARRAY['administrador']::app_perfil[]));

CREATE POLICY "profiles self update" ON public.profiles FOR UPDATE TO authenticated
USING (id = auth.uid() OR public.tem_perfil(ARRAY['administrador']::app_perfil[]))
WITH CHECK (id = auth.uid() OR public.tem_perfil(ARRAY['administrador']::app_perfil[]));

CREATE POLICY "profiles admin insert" ON public.profiles FOR INSERT TO authenticated
WITH CHECK (public.tem_perfil(ARRAY['administrador']::app_perfil[]));

CREATE POLICY "profiles admin delete" ON public.profiles FOR DELETE TO authenticated
USING (public.tem_perfil(ARRAY['administrador']::app_perfil[]));

-- 2) anexos -------------------------------------------------------------
DROP POLICY IF EXISTS "anex escrita autenticada" ON public.anexos;
DROP POLICY IF EXISTS "anex leitura autenticada" ON public.anexos;

CREATE POLICY "anexos leitura ativa" ON public.anexos FOR SELECT TO authenticated
USING (public.is_authenticated_active());

CREATE POLICY "anexos insere proprio" ON public.anexos FOR INSERT TO authenticated
WITH CHECK (public.is_authenticated_active() AND enviado_por = auth.uid());

CREATE POLICY "anexos atualiza proprio" ON public.anexos FOR UPDATE TO authenticated
USING (enviado_por = auth.uid() OR public.tem_perfil(ARRAY['administrador']::app_perfil[]))
WITH CHECK (enviado_por = auth.uid() OR public.tem_perfil(ARRAY['administrador']::app_perfil[]));

CREATE POLICY "anexos remove proprio" ON public.anexos FOR DELETE TO authenticated
USING (enviado_por = auth.uid() OR public.tem_perfil(ARRAY['administrador']::app_perfil[]));

-- 3) comentarios --------------------------------------------------------
DROP POLICY IF EXISTS "com escrita autenticada" ON public.comentarios;
DROP POLICY IF EXISTS "com leitura autenticada" ON public.comentarios;

CREATE POLICY "comentarios leitura ativa" ON public.comentarios FOR SELECT TO authenticated
USING (public.is_authenticated_active());

CREATE POLICY "comentarios insere proprio" ON public.comentarios FOR INSERT TO authenticated
WITH CHECK (public.is_authenticated_active() AND autor_id = auth.uid());

CREATE POLICY "comentarios atualiza proprio" ON public.comentarios FOR UPDATE TO authenticated
USING (autor_id = auth.uid()) WITH CHECK (autor_id = auth.uid());

CREATE POLICY "comentarios remove proprio" ON public.comentarios FOR DELETE TO authenticated
USING (autor_id = auth.uid() OR public.tem_perfil(ARRAY['administrador']::app_perfil[]));

-- 4) chamados -----------------------------------------------------------
DROP POLICY IF EXISTS "cham escrita autenticada" ON public.chamados;
DROP POLICY IF EXISTS "cham leitura autenticada" ON public.chamados;

CREATE POLICY "chamados leitura ativa" ON public.chamados FOR SELECT TO authenticated
USING (public.is_authenticated_active());

CREATE POLICY "chamados insere operacional" ON public.chamados FOR INSERT TO authenticated
WITH CHECK (public.perfil_atual() IS NOT NULL AND public.perfil_atual() <> 'consulta'::app_perfil);

CREATE POLICY "chamados atualiza operacional" ON public.chamados FOR UPDATE TO authenticated
USING (public.perfil_atual() IS NOT NULL AND public.perfil_atual() <> 'consulta'::app_perfil)
WITH CHECK (public.perfil_atual() IS NOT NULL AND public.perfil_atual() <> 'consulta'::app_perfil);

CREATE POLICY "chamados remove admin" ON public.chamados FOR DELETE TO authenticated
USING (public.tem_perfil(ARRAY['administrador']::app_perfil[]));

-- 5) aprovacoes ---------------------------------------------------------
DROP POLICY IF EXISTS "apr escrita autenticada" ON public.aprovacoes;
DROP POLICY IF EXISTS "apr leitura autenticada" ON public.aprovacoes;

CREATE POLICY "aprovacoes leitura restrita" ON public.aprovacoes FOR SELECT TO authenticated
USING (
  solicitante_id = auth.uid()
  OR aprovador_id = auth.uid()
  OR public.tem_perfil(ARRAY['gerente_comercial','diretoria','administrador']::app_perfil[])
);

CREATE POLICY "aprovacoes escrita admin" ON public.aprovacoes FOR ALL TO authenticated
USING (public.tem_perfil(ARRAY['administrador']::app_perfil[]))
WITH CHECK (public.tem_perfil(ARRAY['administrador']::app_perfil[]));

-- 6) oportunidades ------------------------------------------------------
DROP POLICY IF EXISTS "oport escrita autenticada" ON public.oportunidades;
DROP POLICY IF EXISTS "oport leitura autenticada" ON public.oportunidades;

CREATE POLICY "oportunidades leitura restrita" ON public.oportunidades FOR SELECT TO authenticated
USING (public.tem_perfil(ARRAY['comercial','gerente_comercial','diretoria','financeiro','administrador']::app_perfil[]));

CREATE POLICY "oportunidades escrita comercial" ON public.oportunidades FOR ALL TO authenticated
USING (public.tem_perfil(ARRAY['comercial','gerente_comercial','administrador']::app_perfil[]))
WITH CHECK (public.tem_perfil(ARRAY['comercial','gerente_comercial','administrador']::app_perfil[]));

DROP POLICY IF EXISTS "oport_veic escrita autenticada" ON public.oportunidade_veiculos;
DROP POLICY IF EXISTS "oport_veic leitura autenticada" ON public.oportunidade_veiculos;

CREATE POLICY "oport_veic leitura restrita" ON public.oportunidade_veiculos FOR SELECT TO authenticated
USING (public.tem_perfil(ARRAY['comercial','gerente_comercial','diretoria','financeiro','administrador']::app_perfil[]));

CREATE POLICY "oport_veic escrita comercial" ON public.oportunidade_veiculos FOR ALL TO authenticated
USING (public.tem_perfil(ARRAY['comercial','gerente_comercial','administrador']::app_perfil[]))
WITH CHECK (public.tem_perfil(ARRAY['comercial','gerente_comercial','administrador']::app_perfil[]));

-- 7) historico_auditoria ------------------------------------------------
DROP POLICY IF EXISTS "hist leitura autenticada" ON public.historico_auditoria;
DROP POLICY IF EXISTS "hist insert autenticada" ON public.historico_auditoria;

CREATE POLICY "hist leitura restrita" ON public.historico_auditoria FOR SELECT TO authenticated
USING (public.tem_perfil(ARRAY['administrador','diretoria','gerente_comercial','consulta']::app_perfil[]));

CREATE POLICY "hist insert proprio" ON public.historico_auditoria FOR INSERT TO authenticated
WITH CHECK (public.is_authenticated_active() AND (usuario_id IS NULL OR usuario_id = auth.uid()));

-- 8) codigo_sequencia ---------------------------------------------------
DROP POLICY IF EXISTS "codigo_sequencia leitura autenticada" ON public.codigo_sequencia;
CREATE POLICY "codigo_sequencia leitura admin" ON public.codigo_sequencia FOR SELECT TO authenticated
USING (public.tem_perfil(ARRAY['administrador']::app_perfil[]));

-- 9) config_sla ---------------------------------------------------------
DROP POLICY IF EXISTS "sla admin escreve" ON public.config_sla;
DROP POLICY IF EXISTS "sla leitura autenticada" ON public.config_sla;
CREATE POLICY "sla leitura ativa" ON public.config_sla FOR SELECT TO authenticated
USING (public.is_authenticated_active());

-- 10) execução de funções ------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', r.sig);
  END LOOP;

  FOR r IN
    SELECT p.oid::regprocedure AS sig, p.proname
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND (p.proname LIKE 'tg\_%' OR p.proname IN (
            'auditar','avaliar_gate_liberacao','notificar','notificar_perfis',
            'handle_new_user_role','perfil_to_area','chamado_tipo_perfis'))
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', r.sig);
  END LOOP;
END $$;