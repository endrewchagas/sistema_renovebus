REVOKE EXECUTE ON FUNCTION public.abrir_chamado_area(uuid, text, text) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.concluir_chamado_area(uuid, text) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.confirmar_recebimento(uuid, text, numeric, date, text) FROM anon, public;
REVOKE EXECUTE ON FUNCTION public.avaliar_gate_liberacao(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.abrir_chamado_area(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.concluir_chamado_area(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirmar_recebimento(uuid, text, numeric, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.avaliar_gate_liberacao(uuid) TO authenticated;