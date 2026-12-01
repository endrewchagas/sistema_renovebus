-- 1) Auditoria: remover perfil 'consulta' da leitura
DROP POLICY IF EXISTS "hist leitura restrita" ON public.historico_auditoria;
CREATE POLICY "hist leitura restrita" ON public.historico_auditoria
FOR SELECT TO authenticated
USING (public.tem_perfil(ARRAY['administrador','diretoria','gerente_comercial']::public.app_perfil[]));

-- 2) Clientes: restringir leitura/escrita a usuários autenticados e ativos
REVOKE ALL ON public.clientes FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.clientes TO authenticated;

DROP POLICY IF EXISTS clientes_select ON public.clientes;
CREATE POLICY clientes_select ON public.clientes
FOR SELECT TO authenticated
USING (
  public.is_authenticated_active()
  AND (public.cliente_gestao() OR vendedor_id = auth.uid() OR criado_por = auth.uid())
);

DROP POLICY IF EXISTS clientes_update ON public.clientes;
CREATE POLICY clientes_update ON public.clientes
FOR UPDATE TO authenticated
USING (
  public.tem_perfil(ARRAY['comercial','gerente_comercial','diretoria','administrador']::public.app_perfil[])
  AND (public.cliente_gestao() OR vendedor_id = auth.uid() OR criado_por = auth.uid())
)
WITH CHECK (
  public.tem_perfil(ARRAY['comercial','gerente_comercial','diretoria','administrador']::public.app_perfil[])
  AND (public.cliente_gestao() OR vendedor_id = auth.uid() OR criado_por = auth.uid())
);

DROP POLICY IF EXISTS clientes_delete ON public.clientes;
CREATE POLICY clientes_delete ON public.clientes
FOR DELETE TO authenticated
USING (public.cliente_gestao());

-- 3) Funções SECURITY DEFINER não devem ser executáveis por anônimos
REVOKE ALL ON FUNCTION public.abrir_orcamento(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.concluir_orcamento(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abrir_orcamento(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.concluir_orcamento(uuid) TO authenticated;