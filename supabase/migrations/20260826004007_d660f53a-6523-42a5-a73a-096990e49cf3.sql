CREATE OR REPLACE FUNCTION public.abrir_transferencia_pos_entrega(p_veiculo uuid, p_data date DEFAULT CURRENT_DATE)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_existente uuid; v_chamado uuid; v_codigo text; v_horas int;
  v_oport uuid; v_comprador text; v_prazo date;
  v_uid uuid := auth.uid(); v_perfil app_perfil;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil IS NULL OR v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode abrir o acompanhamento da transferência.';
  END IF;

  SELECT id INTO v_existente FROM public.chamados
   WHERE veiculo_id = p_veiculo AND tipo = 'ENTREGA_POSVENDA'
     AND status <> 'CANCELADO' LIMIT 1;
  IF v_existente IS NOT NULL THEN RETURN v_existente; END IF;

  v_oport := public.oportunidade_do_veiculo(p_veiculo);
  SELECT cliente_nome INTO v_comprador FROM public.oportunidades WHERE id = v_oport;
  v_prazo := p_data + 30;

  SELECT prazo_horas INTO v_horas FROM public.config_sla WHERE tipo_chamado = 'ENTREGA_POSVENDA';
  v_codigo := public.proximo_codigo('CH');

  INSERT INTO public.chamados (codigo, veiculo_id, oportunidade_id, escopo, tipo, solicitante_id, status, aberto_em, prazo_sla, observacoes)
  VALUES (v_codigo, p_veiculo, v_oport, 'VEICULO'::chamado_escopo, 'ENTREGA_POSVENDA'::chamado_tipo,
          auth.uid(), 'ABERTO', now(),
          CASE WHEN v_horas IS NOT NULL THEN now() + make_interval(hours => v_horas) END,
          'Acompanhamento da transferência de propriedade — prazo legal de 30 dias.')
  RETURNING id INTO v_chamado;

  INSERT INTO public.chamado_transferencia_info
    (chamado_id, veiculo_id, oportunidade_id, data_entrega, prazo_limite, responsavel_transferencia)
  VALUES (v_chamado, p_veiculo, v_oport, p_data, v_prazo, v_comprador)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.transferencia_alertas (chamado_id, marco, data_prevista, destinatarios)
  VALUES
    (v_chamado, 'D-15', v_prazo - 15, 'Comercial, Gerência comercial'),
    (v_chamado, 'D-5',  v_prazo - 5,  'Comercial, Gerência comercial'),
    (v_chamado, 'D+1',  v_prazo + 1,  'Gerência comercial, Diretoria'),
    (v_chamado, 'D+30', v_prazo + 30, 'Gerência comercial, Diretoria')
  ON CONFLICT DO NOTHING;

  PERFORM public.notificar_perfis(
    ARRAY['comercial','gerente_comercial']::app_perfil[],
    'transferencia_aberta',
    'Transferência de propriedade em acompanhamento',
    'Prazo legal até ' || to_char(v_prazo, 'DD/MM/YYYY') || '.',
    'chamado', v_chamado, '/chamados/' || v_chamado, NULL);

  PERFORM public.auditar('chamado', v_chamado, 'transferencia_aberta', 'prazo_limite', NULL, v_prazo::text);
  RETURN v_chamado;
END $function$;

REVOKE EXECUTE ON FUNCTION public.processar_alertas_transferencia() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.processar_alertas_transferencia() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.processar_alertas_transferencia() TO service_role;