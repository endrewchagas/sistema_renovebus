DROP POLICY IF EXISTS "chamados insere operacional" ON public.chamados;
CREATE POLICY "chamados insere operacional"
ON public.chamados
FOR INSERT
TO authenticated
WITH CHECK (
  tem_perfil(ARRAY['administrador'::app_perfil])
  OR (
    perfil_atual() IS NOT NULL
    AND perfil_atual() <> 'consulta'::app_perfil
    AND tem_perfil(chamado_tipo_perfis(tipo))
  )
);