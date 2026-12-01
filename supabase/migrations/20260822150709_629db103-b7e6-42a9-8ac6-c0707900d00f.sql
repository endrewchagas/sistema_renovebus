DROP POLICY IF EXISTS "config_sla_admin_write" ON public.config_sla;

CREATE POLICY "config_sla_admin_write"
ON public.config_sla
FOR ALL
TO authenticated
USING (public.tem_perfil(ARRAY['administrador']::app_perfil[]))
WITH CHECK (public.tem_perfil(ARRAY['administrador']::app_perfil[]));