REVOKE EXECUTE ON FUNCTION public.pode_ver_oportunidade(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.pode_editar_oportunidade(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_ver_oportunidade(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.pode_editar_oportunidade(uuid) TO authenticated, service_role;