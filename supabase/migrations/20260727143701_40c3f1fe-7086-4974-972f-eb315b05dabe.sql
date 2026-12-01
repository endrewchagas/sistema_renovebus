REVOKE EXECUTE ON FUNCTION public.propor_valor_venda(uuid, numeric, text, text) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.decidir_aprovacao(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.propor_valor_venda(uuid, numeric, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.decidir_aprovacao(uuid, text, text) TO authenticated, service_role;