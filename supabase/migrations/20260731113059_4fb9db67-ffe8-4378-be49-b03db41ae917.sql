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
  v_status_op oportunidade_status; v_tipo_cliente tipo_cliente;
  v_qtd int; v_valor numeric;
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

  IF v_tipo = 'CONTRATO' THEN
    IF v_oport IS NULL THEN
      RAISE EXCEPTION 'O veículo não está vinculado a nenhuma oportunidade.';
    END IF;
    SELECT status_oportunidade, tipo_cliente INTO v_status_op, v_tipo_cliente
      FROM public.oportunidades WHERE id = v_oport;
    IF v_status_op NOT IN ('VENDA_CONFIRMADA','EM_EXECUCAO') THEN
      RAISE EXCEPTION 'O contrato exige a venda confirmada da oportunidade.';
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

  IF v_tipo = 'PREPARACAO' AND NOT public.tem_quitacao(v_oport, p_veiculo) THEN
    RAISE EXCEPTION 'Aguardando confirmação da quitação pelo Financeiro.';
  END IF;

  IF v_tipo = 'NOTA_FISCAL' AND NOT public.avaliar_gate_liberacao(p_veiculo) THEN
    RAISE EXCEPTION 'Nota fiscal bloqueada — o gate de liberação desta unidade ainda não está aberto.';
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

REVOKE ALL ON FUNCTION public.abrir_chamado_area(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.abrir_chamado_area(uuid, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.abrir_chamado_area(uuid, text, text) TO authenticated;