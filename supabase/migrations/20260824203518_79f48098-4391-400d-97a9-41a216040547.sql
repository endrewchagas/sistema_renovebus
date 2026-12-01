CREATE OR REPLACE FUNCTION public.tem_embarcados_retirados(_veiculo uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.chamados c
     WHERE c.tipo = 'RETIRADA_EMBARCADOS'
       AND c.status = 'CONCLUIDO'
       AND c.veiculo_id = _veiculo
       AND (public.oportunidade_do_veiculo(_veiculo) IS NULL
            OR c.oportunidade_id IS NULL
            OR c.oportunidade_id = public.oportunidade_do_veiculo(_veiculo))
  )
$function$;

REVOKE EXECUTE ON FUNCTION public.tem_embarcados_retirados(uuid) FROM anon;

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

  IF v_tipo IN ('DOCUMENTACAO','MULTAS_DEBITOS')
     AND NOT public.tem_documento_veiculo(p_veiculo) THEN
    RAISE EXCEPTION 'Anexe o documento do veículo (CRLV) antes de acionar esta área.';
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
    IF NOT public.tem_pagamento_confirmado(v_oport, p_veiculo) THEN
      RAISE EXCEPTION 'Contrato bloqueado — aguardando confirmação do sinal ou da quitação pelo Financeiro.';
    END IF;
    -- Trava a linha do chamado já aberto: evita corrida entre dois cliques simultâneos.
    SELECT id INTO v_existente FROM public.chamados
     WHERE oportunidade_id = v_oport AND tipo = 'CONTRATO'
       AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO')
     LIMIT 1
     FOR UPDATE;
    IF v_existente IS NOT NULL THEN RETURN v_existente; END IF;
  ELSE
    SELECT id INTO v_existente FROM public.chamados
     WHERE veiculo_id = p_veiculo AND tipo = v_tipo
       AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO')
     LIMIT 1
     FOR UPDATE;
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
    IF NOT public.tem_embarcados_retirados(p_veiculo) THEN
      v_falta := v_falta || 'Retirada de embarcados pendente';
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

  BEGIN
    INSERT INTO public.chamados (codigo, veiculo_id, oportunidade_id, escopo, tipo, solicitante_id, status, aberto_em, prazo_sla, observacoes)
    VALUES (v_codigo, p_veiculo, v_oport,
            CASE WHEN v_tipo IN ('FINANCEIRO','CONTRATO') THEN 'OPORTUNIDADE'::chamado_escopo ELSE 'VEICULO'::chamado_escopo END,
            v_tipo, v_uid, 'ABERTO', now(),
            CASE WHEN v_horas IS NOT NULL THEN now() + make_interval(hours => v_horas) END, p_observacoes)
    RETURNING id INTO v_chamado;
  EXCEPTION WHEN unique_violation THEN
    IF v_tipo IN ('FINANCEIRO','CONTRATO') AND v_oport IS NOT NULL THEN
      SELECT id INTO v_existente FROM public.chamados
       WHERE oportunidade_id = v_oport AND tipo = v_tipo
         AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO')
       LIMIT 1;
    ELSE
      SELECT id INTO v_existente FROM public.chamados
       WHERE veiculo_id = p_veiculo AND tipo = v_tipo
         AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO')
       LIMIT 1;
    END IF;
    IF v_existente IS NULL THEN RAISE; END IF;
    RETURN v_existente;
  END;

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

CREATE OR REPLACE FUNCTION public.avaliar_gate_liberacao(p_veiculo uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_oport uuid; v_fin boolean; v_ctr boolean;
  v_tipo chamado_tipo; v_unidade_ok boolean := true;
BEGIN
  -- Verificação explícita de cada etapa obrigatória de unidade.
  FOREACH v_tipo IN ARRAY ARRAY['DOCUMENTACAO','MULTAS_DEBITOS','PREPARACAO']::chamado_tipo[] LOOP
    IF NOT EXISTS (SELECT 1 FROM public.chamados
                    WHERE veiculo_id = p_veiculo AND tipo = v_tipo AND status = 'CONCLUIDO') THEN
      v_unidade_ok := false;
    END IF;
  END LOOP;

  -- Retirada de itens embarcados também é condição de unidade.
  IF NOT public.tem_embarcados_retirados(p_veiculo) THEN
    v_unidade_ok := false;
  END IF;

  v_oport := public.oportunidade_do_veiculo(p_veiculo);

  SELECT EXISTS (SELECT 1 FROM public.chamados
                  WHERE tipo = 'FINANCEIRO' AND status = 'CONCLUIDO'
                    AND ((v_oport IS NOT NULL AND oportunidade_id = v_oport)
                      OR veiculo_id = p_veiculo))
    INTO v_fin;
  SELECT EXISTS (SELECT 1 FROM public.chamados
                  WHERE tipo = 'CONTRATO' AND status = 'CONCLUIDO'
                    AND ((v_oport IS NOT NULL AND oportunidade_id = v_oport)
                      OR veiculo_id = p_veiculo))
    INTO v_ctr;

  IF v_unidade_ok AND v_fin AND v_ctr THEN
    UPDATE public.veiculos SET status_veiculo = 'PRONTO_PARA_ENTREGA', updated_at = now()
     WHERE id = p_veiculo
       AND status_veiculo NOT IN ('PRONTO_PARA_ENTREGA','ENTREGA_AGENDADA','ENTREGUE','CANCELADO');
    INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
    VALUES ('veiculo', p_veiculo, auth.uid(), 'gate_liberacao', 'status_veiculo', 'PRONTO_PARA_ENTREGA');
    RETURN true;
  END IF;
  RETURN false;
END $function$;