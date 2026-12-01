DROP POLICY IF EXISTS "chamados atualiza operacional" ON public.chamados;

CREATE POLICY "chamados atualiza area responsavel"
ON public.chamados
FOR UPDATE
TO authenticated
USING (
  public.tem_perfil(ARRAY['administrador']::app_perfil[])
  OR public.tem_perfil(public.chamado_tipo_perfis(tipo))
)
WITH CHECK (
  public.tem_perfil(ARRAY['administrador']::app_perfil[])
  OR public.tem_perfil(public.chamado_tipo_perfis(tipo))
);