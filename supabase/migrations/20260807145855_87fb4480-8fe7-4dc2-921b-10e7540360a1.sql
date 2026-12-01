CREATE OR REPLACE FUNCTION public.registrar_entrega(p_chamado uuid, p_recebedor_nome text, p_recebedor_cpf text, p_km text DEFAULT NULL::text, p_aceite boolean DEFAULT false)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_tipo chamado_tipo; v_status chamado_status; v_veiculo uuid; v_oport uuid;
  v_pend int; v_restante int; v_div text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode registrar a entrega.';
  END IF;

  SELECT tipo, status, veiculo_id, oportunidade_id INTO v_tipo, v_status, v_veiculo, v_oport
    FROM public.chamados WHERE id = p_chamado FOR UPDATE;
  IF v_tipo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_tipo <> 'ENTREGA' THEN RAISE EXCEPTION 'Este chamado não é de entrega.'; END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Entrega já registrada.'; END IF;
  v_oport := COALESCE(v_oport, public.oportunidade_do_veiculo(v_veiculo));

  SELECT COUNT(*) INTO v_pend FROM public.entrega_checklist_itens
   WHERE chamado_id = p_chamado AND conferido = false
     AND COALESCE(btrim(divergencia), '') = '';
  IF v_pend > 0 THEN
    RAISE EXCEPTION 'Existem % item(ns) do checklist sem conferência nem divergência registrada.', v_pend;
  END IF;

  IF COALESCE(btrim(p_recebedor_nome),'') = '' OR COALESCE(btrim(p_recebedor_cpf),'') = '' THEN
    RAISE EXCEPTION 'Informe o nome e o CPF de quem recebeu o veículo.';
  END IF;
  IF NOT COALESCE(p_aceite, false) THEN
    RAISE EXCEPTION 'A entrega só é concluída com o aceite do comprador.';
  END IF;

  INSERT INTO public.chamado_entrega_info (chamado_id, veiculo_id) VALUES (p_chamado, v_veiculo)
  ON CONFLICT (chamado_id) DO NOTHING;

  UPDATE public.chamado_entrega_info
     SET recebedor_nome = btrim(p_recebedor_nome),
         recebedor_cpf = btrim(p_recebedor_cpf),
         km_entrega = COALESCE(NULLIF(btrim(p_km), ''), km_entrega),
         data_entrega = COALESCE(data_entrega, current_date),
         hora_entrega = COALESCE(hora_entrega, localtime),
         aceite_comprador = true,
         aceite_em = now(),
         updated_at = now()
   WHERE chamado_id = p_chamado;

  UPDATE public.chamados SET status = 'CONCLUIDO', concluido_em = now(),
         responsavel_id = COALESCE(responsavel_id, v_uid)
   WHERE id = p_chamado;

  UPDATE public.veiculos SET status_veiculo = 'ENTREGUE', updated_at = now() WHERE id = v_veiculo;

  PERFORM public.abrir_transferencia_pos_entrega(v_veiculo, current_date);

  IF v_oport IS NOT NULL THEN
    SELECT COUNT(*) INTO v_restante
      FROM public.oportunidade_veiculos ov
      JOIN public.veiculos v ON v.id = ov.veiculo_id
     WHERE ov.oportunidade_id = v_oport AND v.status_veiculo <> 'ENTREGUE';
    UPDATE public.oportunidades
       SET status_oportunidade = (CASE WHEN v_restante > 0 THEN 'ENTREGA_PARCIAL' ELSE 'CONCLUIDA' END)::public.oportunidade_status
     WHERE id = v_oport;
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', p_chamado, v_uid, 'entrega_registrada', 'status', 'CONCLUIDO');
  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('veiculo', v_veiculo, v_uid, 'entrega_registrada', 'status_veiculo', 'ENTREGUE');

  SELECT string_agg(descricao || ': ' || divergencia, '; ') INTO v_div
    FROM public.entrega_checklist_itens
   WHERE chamado_id = p_chamado AND COALESCE(btrim(divergencia), '') <> '';
  IF v_div IS NOT NULL THEN
    PERFORM public.notificar_perfis(
      ARRAY['comercial','gerente_comercial','manutencao']::app_perfil[],
      'entrega_divergencia',
      'Entrega concluída com divergências',
      v_div,
      'chamado', p_chamado, '/chamados/' || p_chamado, NULL);
  END IF;
END
$fn$;