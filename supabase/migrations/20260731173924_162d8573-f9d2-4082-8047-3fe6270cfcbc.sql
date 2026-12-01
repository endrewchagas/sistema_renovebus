
ALTER TABLE public.chamado_nf_info DROP COLUMN IF EXISTS justificativa_divergencia_data;

CREATE OR REPLACE FUNCTION public.concluir_chamado_area(p_chamado uuid, p_comentario text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_tipo chamado_tipo; v_status chamado_status; v_veiculo uuid; v_oport uuid;
  v_n int; v_pend int; v_bloq boolean; v_total numeric; v_alvo numeric; v_recebido numeric;
  v_prev date; v_sem_foto int;
  v_info public.chamado_contrato_info%ROWTYPE;
  v_nf public.chamado_nf_info%ROWTYPE;
  r record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  SELECT tipo, status, veiculo_id, oportunidade_id INTO v_tipo, v_status, v_veiculo, v_oport
    FROM public.chamados WHERE id = p_chamado FOR UPDATE;
  IF v_tipo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Chamado já concluído.'; END IF;
  v_oport := COALESCE(v_oport, public.oportunidade_do_veiculo(v_veiculo));

  IF v_tipo = 'ENTREGA' THEN
    RAISE EXCEPTION 'A entrega é concluída pelo registro do aceite do comprador.';
  END IF;

  IF v_perfil <> 'administrador' THEN
    IF v_tipo = 'DOCUMENTACAO' AND v_perfil <> 'documentacao' THEN RAISE EXCEPTION 'Apenas a Documentação pode concluir este chamado.'; END IF;
    IF v_tipo = 'MULTAS_DEBITOS' AND v_perfil <> 'multas_debitos' THEN RAISE EXCEPTION 'Apenas Multas e Débitos pode concluir este chamado.'; END IF;
    IF v_tipo = 'FINANCEIRO' AND v_perfil <> 'financeiro' THEN RAISE EXCEPTION 'Apenas o Financeiro pode concluir este chamado.'; END IF;
    IF v_tipo = 'PREPARACAO' AND v_perfil <> 'manutencao' THEN RAISE EXCEPTION 'Apenas a Manutenção pode concluir este chamado.'; END IF;
    IF v_tipo = 'CONTRATO' AND v_perfil NOT IN ('comercial','gerente_comercial') THEN RAISE EXCEPTION 'Apenas o Comercial pode concluir o contrato.'; END IF;
    IF v_tipo = 'NOTA_FISCAL' AND v_perfil NOT IN ('comercial','gerente_comercial') THEN RAISE EXCEPTION 'Apenas o Comercial pode concluir a nota fiscal.'; END IF;
  END IF;

  IF v_tipo = 'DOCUMENTACAO' THEN
    SELECT COUNT(*) INTO v_n FROM public.documentacao_itens WHERE chamado_id = p_chamado;
    IF v_n = 0 THEN RAISE EXCEPTION 'Inclua ao menos um item no checklist de baixas.'; END IF;
    SELECT COUNT(*) INTO v_pend FROM public.documentacao_itens WHERE chamado_id = p_chamado AND status <> 'CONCLUIDO';
    IF v_pend > 0 THEN RAISE EXCEPTION 'Existem % item(ns) do checklist não concluídos.', v_pend; END IF;

  ELSIF v_tipo = 'MULTAS_DEBITOS' THEN
    SELECT COALESCE(bloqueio_impeditivo,false) INTO v_bloq FROM public.chamado_multas_info WHERE chamado_id = p_chamado;
    IF COALESCE(v_bloq,false) THEN RAISE EXCEPTION 'Existe bloqueio impeditivo de transferência. Regularize antes de concluir.'; END IF;
    SELECT COUNT(*) INTO v_pend FROM public.debitos_itens WHERE chamado_id = p_chamado AND status <> 'CONCLUIDO';
    IF v_pend > 0 THEN RAISE EXCEPTION 'Existem % pendência(s) de débito não concluída(s).', v_pend; END IF;

  ELSIF v_tipo = 'FINANCEIRO' THEN
    IF v_oport IS NOT NULL THEN
      v_alvo := public.valor_total_oportunidade(v_oport);
    ELSE
      SELECT COALESCE(valor_de_venda,0) INTO v_alvo FROM public.veiculos WHERE id = v_veiculo;
    END IF;
    v_recebido := public.total_recebido_oportunidade(v_oport, v_veiculo);
    IF NOT public.tem_quitacao(v_oport, v_veiculo) OR v_recebido < v_alvo THEN
      RAISE EXCEPTION 'Registre a quitação integral antes de concluir o chamado financeiro.';
    END IF;

  ELSIF v_tipo = 'CONTRATO' THEN
    SELECT * INTO v_info FROM public.chamado_contrato_info WHERE chamado_id = p_chamado;
    IF v_info.chamado_id IS NULL THEN RAISE EXCEPTION 'Dados do contrato não encontrados.'; END IF;
    SELECT COUNT(*) INTO v_pend FROM public.contrato_docs_itens
      WHERE chamado_id = p_chamado AND aplicavel_a <> 'NAO_APLICAVEL' AND status <> 'CONCLUIDO';
    IF v_pend > 0 THEN
      RAISE EXCEPTION 'Existem % documento(s) do cliente pendente(s).', v_pend;
    END IF;
    IF v_info.assinatura_vendedora_em IS NULL THEN
      RAISE EXCEPTION 'Informe a data de assinatura da vendedora.';
    END IF;
    IF v_info.assinatura_compradora_em IS NULL THEN
      RAISE EXCEPTION 'Informe a data de assinatura da compradora.';
    END IF;
    IF COALESCE(btrim(v_info.contrato_assinado_url), '') = '' THEN
      RAISE EXCEPTION 'Anexe o PDF do contrato assinado pelas duas partes.';
    END IF;

  ELSIF v_tipo = 'NOTA_FISCAL' THEN
    SELECT * INTO v_nf FROM public.chamado_nf_info WHERE chamado_id = p_chamado;
    IF v_nf.chamado_id IS NULL THEN RAISE EXCEPTION 'Dados da nota fiscal não encontrados.'; END IF;
    IF v_nf.data_entrega_agendada IS NULL OR v_nf.hora_entrega_agendada IS NULL
       OR COALESCE(btrim(v_nf.local_entrega),'') = ''
       OR COALESCE(btrim(v_nf.recebedor_nome),'') = ''
       OR COALESCE(btrim(v_nf.recebedor_cpf),'') = '' THEN
      RAISE EXCEPTION 'Complete o agendamento da entrega: data, hora, local e recebedor com nome e CPF.';
    END IF;
    IF COALESCE(btrim(v_nf.numero_nf),'') = ''
       OR COALESCE(btrim(v_nf.serie_nf),'') = ''
       OR COALESCE(btrim(v_nf.arquivo_nf_url),'') = ''
       OR v_nf.data_emissao_nf IS NULL THEN
      RAISE EXCEPTION 'Informe número, série, data de emissão e anexe o arquivo da nota fiscal.';
    END IF;
    IF v_nf.data_emissao_nf <> v_nf.data_entrega_agendada THEN
      RAISE EXCEPTION 'A nota fiscal deve ser emitida na data agendada da entrega.';
    END IF;

  ELSIF v_tipo = 'PREPARACAO' THEN
    SELECT data_prevista_entrega INTO v_prev FROM public.chamado_preparacao_info WHERE chamado_id = p_chamado;
    IF v_prev IS NULL THEN
      RAISE EXCEPTION 'Informe a data prevista de entrega antes de concluir a preparação.';
    END IF;
    SELECT COUNT(*) INTO v_pend FROM public.preparacao_itens
      WHERE chamado_id = p_chamado AND (executado = false OR custo_realizado IS NULL);
    IF v_pend > 0 THEN RAISE EXCEPTION 'Existem % item(ns) sem execução ou sem custo realizado.', v_pend; END IF;
    SELECT COUNT(*) INTO v_sem_foto FROM public.preparacao_itens pi
     WHERE pi.chamado_id = p_chamado AND pi.executado = true
       AND NOT EXISTS (SELECT 1 FROM public.anexos a
                        WHERE a.entidade_tipo = 'preparacao_item' AND a.entidade_id = pi.id AND a.tipo = 'FOTO');
    IF v_sem_foto > 0 THEN
      RAISE EXCEPTION 'Existem % item(ns) executados sem evidência fotográfica.', v_sem_foto;
    END IF;
    SELECT COALESCE(SUM(custo_realizado),0) INTO v_total FROM public.preparacao_itens WHERE chamado_id = p_chamado;
    UPDATE public.veiculos SET custo_preparacao_realizado = v_total, updated_at = now() WHERE id = v_veiculo;
    UPDATE public.chamado_preparacao_info SET data_conclusao_real = current_date, updated_at = now()
      WHERE chamado_id = p_chamado;
  END IF;

  UPDATE public.chamados SET status = 'CONCLUIDO', concluido_em = now(),
         responsavel_id = COALESCE(responsavel_id, v_uid)
   WHERE id = p_chamado;

  IF v_tipo = 'FINANCEIRO' AND v_oport IS NOT NULL THEN
    UPDATE public.oportunidades SET status_oportunidade = 'EM_EXECUCAO'
     WHERE id = v_oport AND status_oportunidade <> 'EM_EXECUCAO';
  END IF;

  IF p_comentario IS NOT NULL AND btrim(p_comentario) <> '' THEN
    INSERT INTO public.comentarios (chamado_id, autor_id, texto) VALUES (p_chamado, v_uid, p_comentario);
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', p_chamado, v_uid, 'conclusao', 'status', 'CONCLUIDO');

  IF v_tipo = 'NOTA_FISCAL' THEN
    UPDATE public.veiculos SET status_veiculo = 'ENTREGA_AGENDADA', updated_at = now()
     WHERE id = v_veiculo AND status_veiculo NOT IN ('ENTREGUE','CANCELADO');
    RETURN;
  END IF;

  IF v_tipo = 'CONTRATO' AND v_oport IS NOT NULL THEN
    FOR r IN SELECT ov.veiculo_id FROM public.oportunidade_veiculos ov WHERE ov.oportunidade_id = v_oport LOOP
      UPDATE public.veiculos
         SET status_veiculo = 'EM_CONTRATACAO', updated_at = now()
       WHERE id = r.veiculo_id
         AND status_veiculo NOT IN ('EM_CONTRATACAO','PRONTO_PARA_ENTREGA','ENTREGA_AGENDADA','ENTREGUE','CANCELADO');
      PERFORM public.avaliar_gate_liberacao(r.veiculo_id);
    END LOOP;
  ELSE
    PERFORM public.avaliar_gate_liberacao(v_veiculo);
  END IF;
END $function$;

-- MOMENTO 1: agendar/reagendar a entrega
CREATE OR REPLACE FUNCTION public.agendar_entrega_nf(
  p_chamado uuid,
  p_data date,
  p_hora time,
  p_local text,
  p_recebedor_nome text,
  p_recebedor_cpf text,
  p_confirmacao text,
  p_motivo text DEFAULT NULL
) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_tipo chamado_tipo; v_status chamado_status; v_veiculo uuid; v_solic uuid; v_cod text;
  v_nf public.chamado_nf_info%ROWTYPE;
  v_reagenda boolean;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode agendar a entrega.';
  END IF;

  SELECT tipo, status, veiculo_id, solicitante_id, codigo
    INTO v_tipo, v_status, v_veiculo, v_solic, v_cod
    FROM public.chamados WHERE id = p_chamado FOR UPDATE;
  IF v_tipo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_tipo <> 'NOTA_FISCAL' THEN RAISE EXCEPTION 'Este chamado não é de nota fiscal.'; END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Chamado já concluído.'; END IF;

  SELECT * INTO v_nf FROM public.chamado_nf_info WHERE chamado_id = p_chamado;
  IF v_nf.chamado_id IS NULL THEN RAISE EXCEPTION 'Dados da nota fiscal não encontrados.'; END IF;

  IF COALESCE(btrim(v_nf.numero_nf),'') <> '' OR COALESCE(btrim(v_nf.arquivo_nf_url),'') <> '' THEN
    RAISE EXCEPTION 'A nota fiscal já foi emitida para esta data. Use "Registrar entrega não realizada" para reagendar.';
  END IF;

  IF p_data IS NULL OR p_hora IS NULL
     OR COALESCE(btrim(p_local),'') = ''
     OR COALESCE(btrim(p_recebedor_nome),'') = ''
     OR COALESCE(btrim(p_recebedor_cpf),'') = ''
     OR COALESCE(btrim(p_confirmacao),'') = '' THEN
    RAISE EXCEPTION 'Informe data, hora, local, recebedor com nome e CPF e como o cliente confirmou.';
  END IF;

  v_reagenda := v_nf.data_entrega_agendada IS NOT NULL;
  IF v_reagenda AND COALESCE(btrim(p_motivo),'') = '' THEN
    RAISE EXCEPTION 'Informe o motivo do reagendamento.';
  END IF;

  UPDATE public.chamado_nf_info SET
    data_entrega_agendada = p_data,
    hora_entrega_agendada = p_hora,
    local_entrega = btrim(p_local),
    recebedor_nome = btrim(p_recebedor_nome),
    recebedor_cpf = btrim(p_recebedor_cpf),
    confirmacao_cliente = btrim(p_confirmacao),
    updated_at = now()
  WHERE chamado_id = p_chamado;

  UPDATE public.veiculos SET status_veiculo = 'ENTREGA_AGENDADA', updated_at = now()
   WHERE id = v_veiculo AND status_veiculo NOT IN ('ENTREGUE','CANCELADO');

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
  VALUES ('chamado', p_chamado, v_uid,
          CASE WHEN v_reagenda THEN 'reagendamento_entrega' ELSE 'agendamento_entrega' END,
          'data_entrega_agendada',
          COALESCE(v_nf.data_entrega_agendada::text,'') ||
            CASE WHEN v_reagenda THEN ' — motivo: ' || btrim(p_motivo) ELSE '' END,
          p_data::text);

  IF p_motivo IS NOT NULL AND btrim(p_motivo) <> '' THEN
    INSERT INTO public.comentarios (chamado_id, autor_id, texto)
    VALUES (p_chamado, v_uid, 'Reagendamento da entrega para ' || to_char(p_data,'DD/MM/YYYY') || ' — ' || btrim(p_motivo));
  END IF;

  IF v_solic IS NOT NULL AND v_solic <> v_uid THEN
    PERFORM public.notificar(v_solic, 'entrega_agendada',
      CASE WHEN v_reagenda THEN 'Entrega reagendada' ELSE 'Entrega agendada' END,
      'Chamado ' || v_cod || ' — entrega em ' || to_char(p_data,'DD/MM/YYYY') || ' às ' || to_char(p_hora,'HH24:MI') || '.',
      'chamado', p_chamado, '/chamados/' || p_chamado::text);
  END IF;

  PERFORM public.notificar_perfis(ARRAY['manutencao']::app_perfil[], 'entrega_agendada',
    CASE WHEN v_reagenda THEN 'Entrega reagendada' ELSE 'Entrega agendada' END,
    'Chamado ' || v_cod || ' — entrega em ' || to_char(p_data,'DD/MM/YYYY') || ' às ' || to_char(p_hora,'HH24:MI') || '.',
    'chamado', p_chamado, '/chamados/' || p_chamado::text, v_uid);
END $function$;

-- MOMENTO 2: emitir a nota e concluir, abrindo a entrega
CREATE OR REPLACE FUNCTION public.registrar_nota_fiscal(
  p_chamado uuid,
  p_numero text,
  p_serie text,
  p_arquivo text,
  p_comentario text DEFAULT NULL
) RETURNS uuid
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tipo chamado_tipo; v_status chamado_status; v_veiculo uuid; v_solic uuid; v_cod text;
  v_nf public.chamado_nf_info%ROWTYPE;
  v_entrega uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT tipo, status, veiculo_id, solicitante_id, codigo
    INTO v_tipo, v_status, v_veiculo, v_solic, v_cod
    FROM public.chamados WHERE id = p_chamado FOR UPDATE;
  IF v_tipo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_tipo <> 'NOTA_FISCAL' THEN RAISE EXCEPTION 'Este chamado não é de nota fiscal.'; END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Chamado já concluído.'; END IF;

  SELECT * INTO v_nf FROM public.chamado_nf_info WHERE chamado_id = p_chamado;
  IF v_nf.chamado_id IS NULL THEN RAISE EXCEPTION 'Dados da nota fiscal não encontrados.'; END IF;
  IF v_nf.data_entrega_agendada IS NULL THEN
    RAISE EXCEPTION 'Confirme o agendamento da entrega antes de emitir a nota fiscal.';
  END IF;
  IF v_nf.data_entrega_agendada <> current_date THEN
    RAISE EXCEPTION 'A nota fiscal deve ser emitida na data agendada da entrega.';
  END IF;
  IF COALESCE(btrim(p_numero),'') = '' OR COALESCE(btrim(p_serie),'') = ''
     OR COALESCE(btrim(p_arquivo),'') = '' THEN
    RAISE EXCEPTION 'Informe número, série e anexe o arquivo da nota fiscal.';
  END IF;

  UPDATE public.chamado_nf_info SET
    numero_nf = btrim(p_numero),
    serie_nf = btrim(p_serie),
    arquivo_nf_url = btrim(p_arquivo),
    data_emissao_nf = current_date,
    updated_at = now()
  WHERE chamado_id = p_chamado;

  PERFORM public.concluir_chamado_area(p_chamado, p_comentario);

  v_entrega := public.abrir_chamado_area(v_veiculo, 'ENTREGA', 'Aberto automaticamente após a emissão da nota fiscal.');

  IF v_solic IS NOT NULL AND v_solic <> v_uid THEN
    PERFORM public.notificar(v_solic, 'nota_emitida', 'Nota fiscal emitida',
      'Chamado ' || v_cod || ' — nota ' || btrim(p_numero) || '/' || btrim(p_serie) || ' emitida. Entrega liberada.',
      'chamado', v_entrega, '/chamados/' || v_entrega::text);
  END IF;

  RETURN v_entrega;
END $function$;

-- EXCEÇÃO CONTROLADA: entrega não realizada na data agendada
CREATE OR REPLACE FUNCTION public.registrar_entrega_nao_realizada(
  p_chamado uuid,
  p_motivo text
) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_veiculo uuid; v_cod text; v_tipo chamado_tipo;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode registrar a entrega não realizada.';
  END IF;
  IF COALESCE(btrim(p_motivo),'') = '' THEN RAISE EXCEPTION 'Informe o motivo da entrega não realizada.'; END IF;

  SELECT tipo, veiculo_id, codigo INTO v_tipo, v_veiculo, v_cod FROM public.chamados WHERE id = p_chamado;
  IF v_tipo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;

  UPDATE public.veiculos SET status_veiculo = 'PRONTO_PARA_ENTREGA', updated_at = now()
   WHERE id = v_veiculo AND status_veiculo NOT IN ('ENTREGUE','CANCELADO');

  INSERT INTO public.comentarios (chamado_id, autor_id, texto)
  VALUES (p_chamado, v_uid, 'Entrega não realizada na data agendada — ' || btrim(p_motivo));

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', p_chamado, v_uid, 'entrega_nao_realizada', 'motivo', btrim(p_motivo));

  PERFORM public.notificar_perfis(ARRAY['gerente_comercial']::app_perfil[], 'entrega_nao_realizada',
    'Entrega não realizada',
    'Chamado ' || v_cod || ' — ' || btrim(p_motivo),
    'chamado', p_chamado, '/chamados/' || p_chamado::text, NULL);
END $function$;

REVOKE ALL ON FUNCTION public.agendar_entrega_nf(uuid,date,time,text,text,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.registrar_nota_fiscal(uuid,text,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.registrar_entrega_nao_realizada(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agendar_entrega_nf(uuid,date,time,text,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_nota_fiscal(uuid,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_entrega_nao_realizada(uuid,text) TO authenticated;
