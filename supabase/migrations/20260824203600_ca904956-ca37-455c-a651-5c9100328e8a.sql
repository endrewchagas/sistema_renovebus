REVOKE EXECUTE ON FUNCTION public.tem_embarcados_retirados(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tem_embarcados_retirados(uuid) TO authenticated, service_role;