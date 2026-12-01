-- ============ U1.1 — Novos helpers ============
CREATE OR REPLACE FUNCTION public.tem_recebimento(_oportunidade uuid, _veiculo uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.recebimentos r
     WHERE r.tipo IN ('SINAL','QUITACAO')
       AND ((_oportunidade IS NOT NULL AND (r.oportunidade_id = _oportunidade
              OR r.veiculo_id IN (SELECT veiculo_id FROM public.oportunidade_veiculos
                                   WHERE oportunidade_id = _oportunidade)))
        OR (_oportunidade IS NULL AND r.veiculo_id = _veiculo)))
$$;

CREATE OR REPLACE FUNCTION public.tem_orcamento_concluido(_veiculo uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.orcamentos
                  WHERE veiculo_id = _veiculo AND status = 'CONCLUIDO')
$$;

CREATE OR REPLACE FUNCTION public.preco_aprovado(_veiculo uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.veiculos v
                  WHERE v.id = _veiculo AND COALESCE(v.valor_de_venda,0) > 0)
     AND NOT EXISTS (SELECT 1 FROM public.aprovacoes a
                      WHERE a.veiculo_id = _veiculo AND a.decisao = 'PENDENTE')
$$;

REVOKE ALL ON FUNCTION public.tem_recebimento(uuid,uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tem_orcamento_concluido(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.preco_aprovado(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tem_recebimento(uuid,uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tem_orcamento_concluido(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.preco_aprovado(uuid) TO authenticated;

-- ============ U1.2 — propor_valor_venda exige orçamento concluído ============
CREATE OR REPLACE FUNCTION public.propor_valor_venda(p_veiculo uuid, p_valor numeric, p_cliente text DEFAULT NULL::text, p_justificativa text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_ata numeric; v_custo numeric; v_sug numeric;
  v_desc numeric; v_margem numeric; v_margem_pct numeric;
  v_limite numeric; v_nivel aprovacao_nivel; v_ap uuid;
  v_pendente uuid; v_status veiculo_status;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode propor valor de venda.';
  END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN RAISE EXCEPTION 'Informe um valor proposto válido.'; END IF;

  SELECT COALESCE(preco_ata,0), COALESCE(custo_preparacao_orcado,0), status_veiculo
    INTO v_ata, v_custo, v_status
    FROM public.veiculos WHERE id = p_veiculo FOR UPDATE;
  IF v_status IS NULL THEN RAISE EXCEPTION 'Veículo não encontrado.'; END IF;

  IF NOT public.tem_orcamento_concluido(p_veiculo) THEN
    RAISE EXCEPTION 'Não é possível propor o valor de venda sem orçamento concluído pela Manutenção. O preço sugerido depende do custo de preparação orçado.';
  END IF;

  SELECT id INTO v_pendente FROM public.aprovacoes
   WHERE veiculo_id = p_veiculo AND decisao = 'PENDENTE' LIMIT 1;
  IF v_pendente IS NOT NULL THEN
    RAISE EXCEPTION 'Já existe uma solicitação de aprovação pendente para este veículo.';
  END IF;

  v_sug := v_ata + v_custo;
  v_desc := CASE WHEN v_sug > 0 THEN ROUND(((v_sug - p_valor) / v_sug) * 100, 2) ELSE 0 END;
  v_margem := p_valor - v_sug;
  v_margem_pct := CASE WHEN p_valor > 0 THEN ROUND((v_margem / p_valor) * 100, 2) ELSE 0 END;

  SELECT desconto_maximo_percentual INTO v_limite FROM public.config_alcadas
   WHERE nivel = CASE WHEN v_perfil = 'comercial' THEN 'COMERCIAL'
                      WHEN v_perfil = 'gerente_comercial' THEN 'GERENTE_COMERCIAL'
                      ELSE 'DIRETORIA' END;
  v_limite := COALESCE(v_limite, 0);

  IF v_desc <= v_limite THEN
    UPDATE public.veiculos
       SET valor_de_venda = p_valor,
           desconto_pct = v_desc,
           preco_sugerido_venda = v_sug,
           status_veiculo = 'EM_NEGOCIACAO',
           updated_at = now()
     WHERE id = p_veiculo;

    INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
    VALUES ('veiculo', p_veiculo, v_uid, 'proposta', 'valor_de_venda', NULL, p_valor::text),
           ('veiculo', p_veiculo, v_uid, 'status', 'status_veiculo', v_status::text, 'EM_NEGOCIACAO');

    RETURN jsonb_build_object('aprovacao_necessaria', false, 'desconto', v_desc, 'limite', v_limite);
  END IF;

  IF p_justificativa IS NULL OR btrim(p_justificativa) = '' THEN
    RAISE EXCEPTION 'Justificativa é obrigatória para solicitar aprovação.';
  END IF;

  SELECT CASE WHEN v_desc <= COALESCE((SELECT desconto_maximo_percentual FROM public.config_alcadas WHERE nivel='GERENTE_COMERCIAL'),12)
              THEN 'GERENTE'::aprovacao_nivel ELSE 'DIRETORIA'::aprovacao_nivel END INTO v_nivel;

  INSERT INTO public.aprovacoes (
    veiculo_id, nivel, decisao, justificativa, solicitante_id, cliente_nome,
    preco_ata, custo_preparacao, preco_sugerido, valor_proposto,
    desconto_percentual, margem_valor, margem_percentual)
  VALUES (p_veiculo, v_nivel, 'PENDENTE', p_justificativa, v_uid, p_cliente,
    v_ata, v_custo, v_sug, p_valor, v_desc, v_margem, v_margem_pct)
  RETURNING id INTO v_ap;

  UPDATE public.veiculos
     SET valor_de_venda = p_valor, desconto_pct = v_desc, preco_sugerido_venda = v_sug,
         status_veiculo = 'AGUARDANDO_APROVACAO', updated_at = now()
   WHERE id = p_veiculo;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
  VALUES ('veiculo', p_veiculo, v_uid, 'solicitacao_aprovacao', 'desconto_pct', NULL, v_desc::text),
         ('veiculo', p_veiculo, v_uid, 'status', 'status_veiculo', v_status::text, 'AGUARDANDO_APROVACAO');

  RETURN jsonb_build_object('aprovacao_necessaria', true, 'aprovacao_id', v_ap,
                            'nivel', v_nivel::text, 'desconto', v_desc, 'limite', v_limite);
END $function$;

-- ============ U1.3 — abrir_chamado_area: gates por tipo ============
CREATE OR REPLACE FUNCTION public.abrir_chamado_area(p_veiculo uuid, p_tipo text, p_observacoes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil; v_tipo chamado_tipo; v_codigo text; v_horas int;
  v_chamado uuid; v_existente uuid; v_orcamento uuid; v_oport uuid;
  v_tipo_cliente tipo_cliente; v_cliente_nome text; v_cliente_id uuid; v_valor numeric;
  v_qtd int; v_falta text[] := ARRAY[]::text[];
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode acionar as áreas.';
  END IF;
  IF p_tipo NOT IN ('DOCUMENTACAO','MULTAS_DEBITOS','FINANCEIRO','PREPARACAO','CONTRATO','NOTA_FISCAL','ENTREGA') THEN
    RAISE EXCEPTION 'Tipo de acionamento inválido.';
  END IF;
  v_tipo := p_tipo::chamado_tipo;
  v_oport := public.oportunidade_do_veiculo(p_veiculo);

  IF v_tipo IN ('DOCUMENTACAO','MULTAS_DEBITOS','FINANCEIRO')
     AND NOT public.preco_aprovado(p_veiculo) THEN
    RAISE EXCEPTION 'Defina o valor de venda na Análise de preço (e aguarde a aprovação de desconto, se houver) antes de acionar as áreas.';
  END IF;

  IF v_tipo = 'CONTRATO' THEN
    IF v_oport IS NULL THEN
      RAISE EXCEPTION 'Defina o cliente e o valor na análise de preço antes de gerar o contrato.';
    END IF;
    SELECT cliente_id, cliente_nome, tipo_cliente,
           COALESCE(valor_total_proposto, valor_proposto, 0)
      INTO v_cliente_id, v_cliente_nome, v_tipo_cliente, v_valor
      FROM public.oportunidades WHERE id = v_oport;
    IF (v_cliente_id IS NULL AND COALESCE(btrim(v_cliente_nome),'') = '') OR COALESCE(v_valor,0) <= 0 THEN
      RAISE EXCEPTION 'Defina o cliente e o valor na análise de preço antes de gerar o contrato.';
    END IF;
    IF NOT public.tem_recebimento(v_oport, p_veiculo) THEN
      RAISE EXCEPTION 'Contrato bloqueado — aguardando o Financeiro confirmar o sinal ou a quitação.';
    END IF;
    SELECT id INTO v_existente FROM public.chamados
     WHERE oportunidade_id = v_oport AND tipo = 'CONTRATO'
       AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO') LIMIT 1;
    IF v_existente IS NOT NULL THEN RETURN v_existente; END IF;
  ELSE
    SELECT id INTO v_existente FROM public.chamados
     WHERE veiculo_id = p_veiculo AND tipo = v_tipo
       AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO') LIMIT 1;
    IF v_existente IS NOT NULL THEN RETURN v_existente; END IF;
  END IF;

  IF v_tipo = 'PREPARACAO' THEN
    IF NOT public.tem_orcamento_concluido(p_veiculo) THEN
      RAISE EXCEPTION 'Preparação bloqueada — não existe orçamento concluído para este veículo. A preparação executa os itens levantados no orçamento.';
    END IF;
    IF NOT public.tem_recebimento(v_oport, p_veiculo) THEN
      RAISE EXCEPTION 'Preparação bloqueada — aguardando o Financeiro confirmar o sinal ou a quitação.';
    END IF;
  END IF;

  IF v_tipo = 'NOTA_FISCAL' THEN
    IF NOT EXISTS (SELECT 1 FROM public.chamados
                    WHERE veiculo_id = p_veiculo AND tipo = 'DOCUMENTACAO' AND status = 'CONCLUIDO') THEN
      v_falta := v_falta || 'documentação concluída';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.chamados
                    WHERE veiculo_id = p_veiculo AND tipo = 'MULTAS_DEBITOS' AND status = 'CONCLUIDO') THEN
      v_falta := v_falta || 'multas e débitos concluídos';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.chamados
                    WHERE veiculo_id = p_veiculo AND tipo = 'PREPARACAO' AND status = 'CONCLUIDO') THEN
      v_falta := v_falta || 'preparação concluída';
    END IF;
    IF NOT public.tem_quitacao(v_oport, p_veiculo) THEN
      v_falta := v_falta || 'quitação integral confirmada pelo Financeiro';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.chamados
                    WHERE tipo = 'CONTRATO' AND status = 'CONCLUIDO'
                      AND ((v_oport IS NOT NULL AND oportunidade_id = v_oport)
                        OR (v_oport IS NULL AND veiculo_id = p_veiculo))) THEN
      v_falta := v_falta || 'contrato concluído';
    END IF;
    IF array_length(v_falta, 1) > 0 THEN
      RAISE EXCEPTION 'Nota fiscal bloqueada — falta: %.', array_to_string(v_falta, ', ');
    END IF;
    PERFORM public.avaliar_gate_liberacao(p_veiculo);
  END IF;

  IF v_tipo = 'ENTREGA' AND NOT EXISTS (
    SELECT 1 FROM public.chamados
     WHERE veiculo_id = p_veiculo AND tipo = 'NOTA_FISCAL' AND status = 'CONCLUIDO'
  ) THEN
    RAISE EXCEPTION 'Entrega bloqueada — a nota fiscal desta unidade ainda não foi emitida.';
  END IF;

  SELECT prazo_horas INTO v_horas FROM public.config_sla WHERE tipo_chamado = v_tipo;
  v_codigo := public.proximo_codigo('CH');

  INSERT INTO public.chamados (codigo, veiculo_id, oportunidade_id, escopo, tipo, solicitante_id, status, aberto_em, prazo_sla, observacoes)
  VALUES (v_codigo, p_veiculo, v_oport,
          CASE WHEN v_tipo IN ('FINANCEIRO','CONTRATO') THEN 'OPORTUNIDADE'::chamado_escopo ELSE 'VEICULO'::chamado_escopo END,
          v_tipo, v_uid, 'ABERTO', now(),
          CASE WHEN v_horas IS NOT NULL THEN now() + make_interval(hours => v_horas) END, p_observacoes)
  RETURNING id INTO v_chamado;

  IF v_tipo = 'MULTAS_DEBITOS' THEN
    INSERT INTO public.chamado_multas_info (chamado_id) VALUES (v_chamado) ON CONFLICT DO NOTHING;
  END IF;

  IF v_tipo = 'NOTA_FISCAL' THEN
    SELECT ov.valor_individual INTO v_valor
      FROM public.oportunidade_veiculos ov
     WHERE ov.veiculo_id = p_veiculo
       AND (v_oport IS NULL OR ov.oportunidade_id = v_oport)
     LIMIT 1;
    IF COALESCE(v_valor, 0) <= 0 THEN
      SELECT COALESCE(valor_de_venda, 0) INTO v_valor FROM public.veiculos WHERE id = p_veiculo;
    END IF;
    INSERT INTO public.chamado_nf_info (chamado_id, veiculo_id, valor_nf)
    VALUES (v_chamado, p_veiculo, NULLIF(COALESCE(v_valor, 0), 0))
    ON CONFLICT DO NOTHING;
  END IF;

  IF v_tipo = 'ENTREGA' THEN
    INSERT INTO public.chamado_entrega_info (chamado_id, veiculo_id)
    VALUES (v_chamado, p_veiculo) ON CONFLICT DO NOTHING;
    PERFORM public.gerar_checklist_entrega(v_chamado);
  END IF;

  IF v_tipo = 'CONTRATO' THEN
    SELECT COUNT(*) INTO v_qtd FROM public.oportunidade_veiculos WHERE oportunidade_id = v_oport;
    v_valor := public.valor_total_oportunidade(v_oport);

    INSERT INTO public.chamado_contrato_info (chamado_id, oportunidade_id, quantidade_veiculos, valor_total)
    VALUES (v_chamado, v_oport, GREATEST(COALESCE(v_qtd,1),1), v_valor)
    ON CONFLICT DO NOTHING;

    IF v_tipo_cliente = 'PJ' THEN
      INSERT INTO public.contrato_docs_itens (chamado_id, documento, aplicavel_a, ordem)
      VALUES
        (v_chamado, 'Contrato social ou última alteração', 'PJ', 1),
        (v_chamado, 'Cartão CNPJ', 'PJ', 2),
        (v_chamado, 'RG e CPF do representante legal', 'PJ', 3),
        (v_chamado, 'Procuração (quando aplicável)', 'PJ', 4),
        (v_chamado, 'Comprovante de endereço', 'PJ', 5);
    ELSE
      INSERT INTO public.contrato_docs_itens (chamado_id, documento, aplicavel_a, ordem)
      VALUES
        (v_chamado, 'RG e CPF', 'PF', 1),
        (v_chamado, 'Comprovante de endereço', 'PF', 2),
        (v_chamado, 'Comprovante de estado civil', 'PF', 3);
    END IF;
  END IF;

  IF v_tipo = 'PREPARACAO' THEN
    INSERT INTO public.chamado_preparacao_info (chamado_id, data_inicio)
    VALUES (v_chamado, current_date) ON CONFLICT DO NOTHING;

    SELECT id INTO v_orcamento FROM public.orcamentos
      WHERE veiculo_id = p_veiculo AND status = 'CONCLUIDO'
      ORDER BY updated_at DESC LIMIT 1;
    IF v_orcamento IS NOT NULL THEN
      INSERT INTO public.preparacao_itens (chamado_id, laudo_item_id, titulo, servico, custo_estimado, observacao, ordem)
      SELECT v_chamado, oi.id, oi.tipo_servico, oi.tipo_servico, COALESCE(oi.valor, 0), oi.observacao,
             ROW_NUMBER() OVER (ORDER BY oi.created_at)
        FROM public.orcamento_itens oi
       WHERE oi.orcamento_id = v_orcamento AND oi.classificacao_custo = 'CUSTO_MANUTENCAO';
    END IF;
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', v_chamado, v_uid, 'criacao', 'tipo', p_tipo);

  RETURN v_chamado;
END $function$;

-- ============ U1.4 — concluir_chamado_area: preparação sem itens ============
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
    SELECT COUNT(*) INTO v_n FROM public.preparacao_itens WHERE chamado_id = p_chamado;
    IF v_n = 0 THEN
      RAISE EXCEPTION 'A preparação não possui nenhum item. Verifique se o orçamento de origem foi concluído antes de abrir a preparação.';
    END IF;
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