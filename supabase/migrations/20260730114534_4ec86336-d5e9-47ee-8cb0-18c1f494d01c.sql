CREATE OR REPLACE FUNCTION public.confirmar_recebimento(p_chamado uuid, p_tipo text, p_valor numeric, p_data date, p_comprovante text DEFAULT NULL::text, p_forma text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_veiculo uuid;
  v_tipo chamado_tipo;
  v_id uuid;
  v_tem_sinal int;
  v_tem_quit int;
  v_contrato numeric;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('financeiro','administrador') THEN
    RAISE EXCEPTION 'Apenas o Financeiro pode confirmar recebimentos.';
  END IF;
  IF p_tipo NOT IN ('SINAL','QUITACAO') THEN RAISE EXCEPTION 'Tipo de recebimento inválido.'; END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN RAISE EXCEPTION 'Informe um valor válido.'; END IF;

  SELECT c.veiculo_id, c.tipo INTO v_veiculo, v_tipo FROM public.chamados c WHERE c.id = p_chamado;
  IF v_veiculo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_tipo <> 'FINANCEIRO' THEN RAISE EXCEPTION 'Chamado não é do tipo Financeiro.'; END IF;

  SELECT COALESCE(valor_de_venda, 0) INTO v_contrato FROM public.veiculos WHERE id = v_veiculo;

  SELECT COUNT(*) INTO v_tem_quit FROM public.recebimentos
   WHERE veiculo_id = v_veiculo AND tipo = 'QUITACAO';
  IF v_tem_quit > 0 THEN
    RAISE EXCEPTION 'Já existe uma quitação registrada para este veículo.';
  END IF;

  IF p_tipo = 'QUITACAO' THEN
    SELECT COUNT(*) INTO v_tem_sinal FROM public.recebimentos
     WHERE veiculo_id = v_veiculo AND tipo = 'SINAL';
    IF v_tem_sinal = 0 AND (v_contrato <= 0 OR p_valor < v_contrato) THEN
      RAISE EXCEPTION 'Registre o sinal antes da quitação, ou informe o valor total da venda (pagamento à vista).';
    END IF;
  END IF;

  INSERT INTO public.recebimentos (chamado_id, veiculo_id, tipo, valor, data_recebimento, comprovante_url, observacao, registrado_por)
  VALUES (p_chamado, v_veiculo, p_tipo::recebimento_tipo, p_valor, COALESCE(p_data, current_date), p_comprovante, NULLIF(btrim(COALESCE(p_forma,'')), ''), v_uid)
  RETURNING id INTO v_id;

  UPDATE public.chamados
     SET status = CASE WHEN status = 'ABERTO' THEN 'EM_ANDAMENTO'::chamado_status ELSE status END,
         responsavel_id = COALESCE(responsavel_id, v_uid)
   WHERE id = p_chamado;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', p_chamado, v_uid, 'recebimento', p_tipo, p_valor::text);

  PERFORM public.avaliar_gate_liberacao(v_veiculo);
  RETURN v_id;
END $function$;

DROP FUNCTION IF EXISTS public.confirmar_recebimento(uuid, text, numeric, date, text);

REVOKE ALL ON FUNCTION public.confirmar_recebimento(uuid, text, numeric, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirmar_recebimento(uuid, text, numeric, date, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.concluir_chamado_area(p_chamado uuid, p_comentario text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_tipo chamado_tipo;
  v_status chamado_status;
  v_veiculo uuid;
  v_n int;
  v_pend int;
  v_bloq boolean;
  v_total numeric;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  SELECT tipo, status, veiculo_id INTO v_tipo, v_status, v_veiculo
    FROM public.chamados WHERE id = p_chamado FOR UPDATE;
  IF v_tipo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Chamado já concluído.'; END IF;

  IF v_perfil <> 'administrador' THEN
    IF v_tipo = 'DOCUMENTACAO' AND v_perfil <> 'documentacao' THEN RAISE EXCEPTION 'Apenas a Documentação pode concluir este chamado.'; END IF;
    IF v_tipo = 'MULTAS_DEBITOS' AND v_perfil <> 'multas_debitos' THEN RAISE EXCEPTION 'Apenas Multas e Débitos pode concluir este chamado.'; END IF;
    IF v_tipo = 'FINANCEIRO' AND v_perfil <> 'financeiro' THEN RAISE EXCEPTION 'Apenas o Financeiro pode concluir este chamado.'; END IF;
    IF v_tipo = 'PREPARACAO' AND v_perfil <> 'manutencao' THEN RAISE EXCEPTION 'Apenas a Manutenção pode concluir este chamado.'; END IF;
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
    SELECT COUNT(*) INTO v_n FROM public.recebimentos WHERE chamado_id = p_chamado AND tipo = 'QUITACAO';
    IF v_n = 0 THEN RAISE EXCEPTION 'Registre a quitação antes de concluir o chamado financeiro.'; END IF;

  ELSIF v_tipo = 'PREPARACAO' THEN
    SELECT COUNT(*) INTO v_pend FROM public.preparacao_itens
      WHERE chamado_id = p_chamado AND (executado = false OR custo_realizado IS NULL);
    IF v_pend > 0 THEN RAISE EXCEPTION 'Existem % item(ns) sem execução ou sem custo realizado.', v_pend; END IF;
    SELECT COALESCE(SUM(custo_realizado),0) INTO v_total FROM public.preparacao_itens WHERE chamado_id = p_chamado;
    UPDATE public.veiculos SET custo_preparacao_realizado = v_total, updated_at = now() WHERE id = v_veiculo;
  END IF;

  UPDATE public.chamados SET status = 'CONCLUIDO', concluido_em = now(),
         responsavel_id = COALESCE(responsavel_id, v_uid)
   WHERE id = p_chamado;

  IF p_comentario IS NOT NULL AND btrim(p_comentario) <> '' THEN
    INSERT INTO public.comentarios (chamado_id, autor_id, texto) VALUES (p_chamado, v_uid, p_comentario);
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', p_chamado, v_uid, 'conclusao', 'status', 'CONCLUIDO');

  PERFORM public.avaliar_gate_liberacao(v_veiculo);
END $function$;

CREATE OR REPLACE FUNCTION public.abrir_chamado_area(p_veiculo uuid, p_tipo text, p_observacoes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_tipo chamado_tipo;
  v_codigo text;
  v_horas int;
  v_chamado uuid;
  v_existente uuid;
  v_quit int;
  v_orcamento uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode acionar as áreas.';
  END IF;
  IF p_tipo NOT IN ('DOCUMENTACAO','MULTAS_DEBITOS','FINANCEIRO','PREPARACAO') THEN
    RAISE EXCEPTION 'Tipo de acionamento inválido.';
  END IF;
  v_tipo := p_tipo::chamado_tipo;

  SELECT id INTO v_existente FROM public.chamados
   WHERE veiculo_id = p_veiculo AND tipo = v_tipo
     AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO') LIMIT 1;
  IF v_existente IS NOT NULL THEN RETURN v_existente; END IF;

  IF v_tipo = 'PREPARACAO' THEN
    SELECT COUNT(*) INTO v_quit FROM public.recebimentos
     WHERE veiculo_id = p_veiculo AND tipo = 'QUITACAO';
    IF v_quit = 0 THEN
      RAISE EXCEPTION 'Aguardando confirmação da quitação pelo Financeiro.';
    END IF;
  END IF;

  SELECT prazo_horas INTO v_horas FROM public.config_sla WHERE tipo_chamado = v_tipo;
  v_codigo := public.proximo_codigo('CH');

  INSERT INTO public.chamados (codigo, veiculo_id, tipo, solicitante_id, status, aberto_em, prazo_sla, observacoes)
  VALUES (v_codigo, p_veiculo, v_tipo, v_uid, 'ABERTO', now(),
          CASE WHEN v_horas IS NOT NULL THEN now() + make_interval(hours => v_horas) END, p_observacoes)
  RETURNING id INTO v_chamado;

  IF v_tipo = 'MULTAS_DEBITOS' THEN
    INSERT INTO public.chamado_multas_info (chamado_id) VALUES (v_chamado) ON CONFLICT DO NOTHING;
  END IF;

  IF v_tipo = 'PREPARACAO' THEN
    SELECT id INTO v_orcamento FROM public.orcamentos
      WHERE veiculo_id = p_veiculo AND status = 'CONCLUIDO'
      ORDER BY updated_at DESC LIMIT 1;
    IF v_orcamento IS NOT NULL THEN
      INSERT INTO public.preparacao_itens (chamado_id, titulo, servico, custo_estimado, ordem)
      SELECT v_chamado, oi.tipo_servico, oi.tipo_servico, COALESCE(oi.valor, 0),
             ROW_NUMBER() OVER (ORDER BY oi.created_at)
        FROM public.orcamento_itens oi
       WHERE oi.orcamento_id = v_orcamento AND oi.classificacao_custo = 'CUSTO_MANUTENCAO';
    END IF;
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', v_chamado, v_uid, 'criacao', 'tipo', p_tipo);

  RETURN v_chamado;
END $function$;