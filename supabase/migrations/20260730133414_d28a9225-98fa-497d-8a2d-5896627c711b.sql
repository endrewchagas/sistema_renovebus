ALTER TABLE public.veiculos ADD COLUMN IF NOT EXISTS demonstracao boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.hom_criar_veiculo(p_sufixo text, p_ata numeric, p_status veiculo_status)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v_id uuid; v_seq text;
BEGIN
  v_seq := to_char(clock_timestamp(),'HH24MISSUS') || floor(random()*900+100)::text;
  INSERT INTO public.veiculos (prefixo, prefixo_frota, placa, modelo, modelo_chassi, marca, chassi,
    ano_fabricacao, ano_modelo, unidade, filial, empresa, status, status_veiculo, preco_ata,
    quilometragem, demonstracao, criado_por, observ_veiculo)
  VALUES ('HOM-'||p_sufixo, 'HOM-'||p_sufixo, 'HOM'||right(v_seq,4),
    'Ônibus Homologação '||p_sufixo, 'Mercedes-Benz O500', 'MARCOPOLO', 'HOM'||v_seq,
    2012, 2013, 'Matriz', 'Matriz', 'Renove', 'CADASTRADO', p_status, p_ata,
    780000, true, auth.uid(), 'Registro de demonstração criado pelo gerador de cenários de homologação.')
  RETURNING id INTO v_id;
  RETURN v_id;
END $fn$;

REVOKE ALL ON FUNCTION public.hom_criar_veiculo(text, numeric, veiculo_status) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.hom_orcamento_concluido(p_veiculo uuid, p_com numeric, p_man numeric)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE v_ch uuid; v_or uuid; v_cod text;
BEGIN
  INSERT INTO public.chamados (veiculo_id, tipo, escopo, status, solicitante_id, responsavel_id,
    aberto_em, concluido_em, observacoes)
  VALUES (p_veiculo, 'ORCAMENTO', 'VEICULO', 'CONCLUIDO', auth.uid(), auth.uid(),
    now() - interval '5 days', now() - interval '2 days', 'Cenário de homologação.')
  RETURNING id, codigo INTO v_ch, v_cod;

  INSERT INTO public.orcamentos (chamado_id, veiculo_id, responsavel_id, data_orcamento, status,
    valor_total, subtotal_custo_comercial, subtotal_custo_manutencao, parecer_tecnico)
  VALUES (v_ch, p_veiculo, auth.uid(), current_date - 2, 'CONCLUIDO',
    p_com + p_man, p_com, p_man, 'Veículo em condição regular. Parecer gerado para homologação.')
  RETURNING id INTO v_or;

  INSERT INTO public.orcamento_itens (orcamento_id, tipo_servico, classificacao_custo, valor)
  VALUES (v_or, 'Higienização, pintura e polimento', 'CUSTO_COMERCIAL', p_com),
         (v_or, 'Revisão mecânica, freios e suspensão', 'CUSTO_MANUTENCAO', p_man);

  UPDATE public.veiculos
     SET custo_comercial_orcado = p_com,
         custo_manutencao_orcado = p_man,
         custo_preparacao_orcado = p_com + p_man,
         preco_sugerido_venda = COALESCE(preco_ata,0) + p_com + p_man,
         status_veiculo = 'ORCAMENTO_CONCLUIDO',
         updated_at = now()
   WHERE id = p_veiculo;

  RETURN v_cod;
END $fn$;

REVOKE ALL ON FUNCTION public.hom_orcamento_concluido(uuid, numeric, numeric) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.gerar_cenario_homologacao(p_cenario text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $fn$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_cliente uuid; v_oport uuid; v_cod_op text;
  v_v1 uuid; v_v2 uuid; v_v3 uuid;
  v_sug numeric; v_total numeric; v_desc numeric; v_limite numeric;
  v_ch uuid; v_cod text; v_nivel aprovacao_nivel;
  v_veics jsonb := '[]'::jsonb; v_chs jsonb := '[]'::jsonb;
  v_prazo date; v_entrega date;
  r record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil IS DISTINCT FROM 'administrador' THEN
    RAISE EXCEPTION 'Apenas o administrador pode gerar cenários de homologação.';
  END IF;
  IF p_cenario NOT IN ('LOTE_3','UNITARIO','TRAVADO','TRANSFERENCIA_ATRASADA') THEN
    RAISE EXCEPTION 'Cenário inválido.';
  END IF;

  SELECT desconto_maximo_percentual INTO v_limite FROM public.config_alcadas WHERE nivel = 'COMERCIAL';
  v_limite := COALESCE(v_limite, 5);

  IF p_cenario = 'LOTE_3' THEN
    INSERT INTO public.clientes (nome, tipo_cliente, documento, telefone, email, uf, vendedor_id, etapa, origem, criado_por, observacoes)
    VALUES ('HOM Viação Serra Azul Ltda', 'PJ', '12.345.678/0001-90', '(11) 90000-0001',
            'compras@homserraazul.teste', 'SP', v_uid, 'NEGOCIACAO', 'Homologação', v_uid,
            'Cliente de demonstração — cenário LOTE_3.')
    RETURNING id INTO v_cliente;

    v_v1 := public.hom_criar_veiculo('L3A', 180000, 'DISPONIVEL');
    v_v2 := public.hom_criar_veiculo('L3B', 195000, 'DISPONIVEL');
    v_v3 := public.hom_criar_veiculo('L3C', 172000, 'DISPONIVEL');

    v_chs := v_chs || to_jsonb(public.hom_orcamento_concluido(v_v1, 6000, 14000));
    v_chs := v_chs || to_jsonb(public.hom_orcamento_concluido(v_v2, 5000, 21000));
    v_chs := v_chs || to_jsonb(public.hom_orcamento_concluido(v_v3, 4500, 11500));

    SELECT COALESCE(SUM(preco_sugerido_venda),0) INTO v_sug
      FROM public.veiculos WHERE id IN (v_v1, v_v2, v_v3);
    v_desc := v_limite + 8;
    v_total := ROUND(v_sug * (1 - v_desc/100), 2);
    v_cod_op := public.proximo_codigo('OP');

    INSERT INTO public.oportunidades (codigo, cliente_nome, cliente_documento, tipo_cliente,
      responsavel_comercial_id, status_oportunidade, valor_proposto, valor_total_proposto,
      desconto_percentual, prazo_entrega_prometido, criado_por)
    VALUES (v_cod_op, 'HOM Viação Serra Azul Ltda', '12.345.678/0001-90', 'PJ', v_uid,
      'EM_APROVACAO', v_total, v_total, v_desc, current_date + 30, v_uid)
    RETURNING id INTO v_oport;

    INSERT INTO public.oportunidade_veiculos (oportunidade_id, veiculo_id, valor_individual)
    SELECT v_oport, id, ROUND(COALESCE(preco_sugerido_venda,0) * (1 - v_desc/100), 2)
      FROM public.veiculos WHERE id IN (v_v1, v_v2, v_v3);

    v_nivel := CASE WHEN v_desc <= COALESCE((SELECT desconto_maximo_percentual FROM public.config_alcadas WHERE nivel='GERENTE_COMERCIAL'), 12)
                    THEN 'GERENTE'::aprovacao_nivel ELSE 'DIRETORIA'::aprovacao_nivel END;

    INSERT INTO public.aprovacoes (oportunidade_id, veiculo_id, nivel, decisao, justificativa,
      solicitante_id, cliente_nome, preco_sugerido, valor_proposto, desconto_percentual,
      margem_valor, margem_percentual)
    VALUES (v_oport, v_v1, v_nivel, 'PENDENTE',
      'Cenário de homologação: desconto de lote acima da alçada do vendedor.',
      v_uid, 'HOM Viação Serra Azul Ltda', v_sug, v_total, v_desc,
      v_total - v_sug, CASE WHEN v_total > 0 THEN ROUND(((v_total - v_sug)/v_total)*100, 2) ELSE 0 END);

    UPDATE public.veiculos SET status_veiculo = 'AGUARDANDO_APROVACAO',
      valor_de_venda = ROUND(COALESCE(preco_sugerido_venda,0) * (1 - v_desc/100), 2),
      desconto_pct = v_desc, updated_at = now()
     WHERE id IN (v_v1, v_v2, v_v3);

  ELSIF p_cenario = 'UNITARIO' THEN
    INSERT INTO public.clientes (nome, tipo_cliente, documento, telefone, email, uf, vendedor_id, etapa, origem, criado_por, observacoes)
    VALUES ('HOM Carlos Eduardo Ramos', 'PF', '123.456.789-00', '(21) 90000-0002',
            'carlos.ramos@teste.com', 'RJ', v_uid, 'NEGOCIACAO', 'Homologação', v_uid,
            'Cliente de demonstração — cenário UNITARIO.')
    RETURNING id INTO v_cliente;

    v_v1 := public.hom_criar_veiculo('UNI', 165000, 'DISPONIVEL');
    v_chs := v_chs || to_jsonb(public.hom_orcamento_concluido(v_v1, 3500, 9500));

    SELECT COALESCE(preco_sugerido_venda,0) INTO v_sug FROM public.veiculos WHERE id = v_v1;
    v_desc := GREATEST(v_limite - 2, 1);
    v_total := ROUND(v_sug * (1 - v_desc/100), 2);
    v_cod_op := public.proximo_codigo('OP');

    INSERT INTO public.oportunidades (codigo, cliente_nome, cliente_documento, tipo_cliente,
      responsavel_comercial_id, status_oportunidade, valor_proposto, valor_total_proposto,
      desconto_percentual, prazo_entrega_prometido, criado_por)
    VALUES (v_cod_op, 'HOM Carlos Eduardo Ramos', '123.456.789-00', 'PF', v_uid,
      'ABERTA', v_total, v_total, v_desc, current_date + 20, v_uid)
    RETURNING id INTO v_oport;

    INSERT INTO public.oportunidade_veiculos (oportunidade_id, veiculo_id, valor_individual)
    VALUES (v_oport, v_v1, v_total);

    UPDATE public.veiculos SET status_veiculo = 'EM_NEGOCIACAO', valor_de_venda = v_total,
      desconto_pct = v_desc, updated_at = now() WHERE id = v_v1;

  ELSIF p_cenario = 'TRAVADO' THEN
    INSERT INTO public.clientes (nome, tipo_cliente, documento, telefone, email, uf, vendedor_id, etapa, origem, criado_por, observacoes)
    VALUES ('HOM Transportes Vale Verde S/A', 'PJ', '98.765.432/0001-10', '(31) 90000-0003',
            'frota@homvaleverde.teste', 'MG', v_uid, 'NEGOCIACAO', 'Homologação', v_uid,
            'Cliente de demonstração — cenário TRAVADO (entrega parcial).')
    RETURNING id INTO v_cliente;

    v_v1 := public.hom_criar_veiculo('TRV-OK', 175000, 'DISPONIVEL');
    v_v2 := public.hom_criar_veiculo('TRV-BLQ', 168000, 'DISPONIVEL');

    v_chs := v_chs || to_jsonb(public.hom_orcamento_concluido(v_v1, 4000, 10000));
    v_chs := v_chs || to_jsonb(public.hom_orcamento_concluido(v_v2, 4200, 12800));

    SELECT COALESCE(SUM(preco_sugerido_venda),0) INTO v_sug
      FROM public.veiculos WHERE id IN (v_v1, v_v2);
    v_desc := GREATEST(v_limite - 1, 1);
    v_total := ROUND(v_sug * (1 - v_desc/100), 2);
    v_cod_op := public.proximo_codigo('OP');

    INSERT INTO public.oportunidades (codigo, cliente_nome, cliente_documento, tipo_cliente,
      responsavel_comercial_id, status_oportunidade, valor_proposto, valor_total_proposto,
      desconto_percentual, prazo_entrega_prometido, criado_por)
    VALUES (v_cod_op, 'HOM Transportes Vale Verde S/A', '98.765.432/0001-10', 'PJ', v_uid,
      'VENDA_CONFIRMADA', v_total, v_total, v_desc, current_date + 25, v_uid)
    RETURNING id INTO v_oport;

    INSERT INTO public.oportunidade_veiculos (oportunidade_id, veiculo_id, valor_individual)
    SELECT v_oport, id, ROUND(COALESCE(preco_sugerido_venda,0) * (1 - v_desc/100), 2)
      FROM public.veiculos WHERE id IN (v_v1, v_v2);

    UPDATE public.veiculos SET status_veiculo = 'EM_REGULARIZACAO',
      valor_de_venda = ROUND(COALESCE(preco_sugerido_venda,0) * (1 - v_desc/100), 2),
      desconto_pct = v_desc, updated_at = now() WHERE id IN (v_v1, v_v2);

    INSERT INTO public.chamados (veiculo_id, oportunidade_id, tipo, escopo, status, solicitante_id, aberto_em, observacoes)
    VALUES (v_v2, v_oport, 'MULTAS_DEBITOS', 'VEICULO', 'EM_ANDAMENTO', v_uid, now() - interval '3 days',
      'Cenário de homologação: veículo com bloqueio impeditivo.')
    RETURNING id, codigo INTO v_ch, v_cod;
    v_chs := v_chs || to_jsonb(v_cod);

    INSERT INTO public.chamado_multas_info (chamado_id, bloqueio_impeditivo, bloqueio_descricao, observacoes)
    VALUES (v_ch, true, 'Bloqueio judicial de transferência registrado no DETRAN-MG.',
      'Cenário de homologação — impede a nota fiscal e a entrega deste veículo.')
    ON CONFLICT (chamado_id) DO UPDATE SET bloqueio_impeditivo = true,
      bloqueio_descricao = EXCLUDED.bloqueio_descricao;

    INSERT INTO public.debitos_itens (chamado_id, tipo, orgao, uf, valor, status, observacao, ordem)
    VALUES (v_ch, 'BLOQUEIO', 'DETRAN-MG', 'MG', 0, 'PENDENTE', 'Bloqueio impeditivo de transferência.', 1),
           (v_ch, 'IPVA', 'SEF-MG', 'MG', 3200, 'PENDENTE', 'IPVA em aberto.', 2);

    INSERT INTO public.chamados (veiculo_id, oportunidade_id, tipo, escopo, status, solicitante_id, aberto_em, observacoes)
    VALUES (v_v1, v_oport, 'MULTAS_DEBITOS', 'VEICULO', 'CONCLUIDO', v_uid, now() - interval '3 days',
      'Cenário de homologação: veículo liberado.')
    RETURNING id, codigo INTO v_ch, v_cod;
    v_chs := v_chs || to_jsonb(v_cod);
    UPDATE public.chamados SET concluido_em = now() - interval '1 day' WHERE id = v_ch;
    INSERT INTO public.chamado_multas_info (chamado_id, bloqueio_impeditivo, observacoes)
    VALUES (v_ch, false, 'Sem pendências — cenário de homologação.')
    ON CONFLICT (chamado_id) DO NOTHING;

  ELSE
    v_v1 := public.hom_criar_veiculo('TRF45', 158000, 'ENTREGUE');
    v_entrega := current_date - 45;
    v_prazo := v_entrega + 30;

    INSERT INTO public.chamados (veiculo_id, tipo, escopo, status, solicitante_id, responsavel_id,
      aberto_em, prazo_sla, observacoes)
    VALUES (v_v1, 'ENTREGA_POSVENDA', 'VEICULO', 'EM_ANDAMENTO', v_uid, v_uid,
      (v_entrega::timestamptz), (v_prazo::timestamptz),
      'Cenário de homologação: transferência de propriedade em atraso.')
    RETURNING id, codigo INTO v_ch, v_cod;
    v_chs := v_chs || to_jsonb(v_cod);

    INSERT INTO public.chamado_transferencia_info (chamado_id, veiculo_id, data_entrega, prazo_limite,
      situacao, responsavel_transferencia, observacoes)
    VALUES (v_ch, v_v1, v_entrega, v_prazo, 'EM_ATRASO', 'Comercial',
      'Entrega realizada há 45 dias sem comprovação de transferência.')
    ON CONFLICT (chamado_id) DO NOTHING;

    INSERT INTO public.transferencia_alertas (chamado_id, marco, data_prevista, enviado_em)
    VALUES (v_ch, 'D-15', v_prazo - 15, (v_prazo - 15)::timestamptz),
           (v_ch, 'D-5',  v_prazo - 5,  (v_prazo - 5)::timestamptz),
           (v_ch, 'D+1',  v_prazo + 1,  NULL),
           (v_ch, 'D+30', v_prazo + 30, NULL);
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'prefixo', prefixo, 'placa', placa,
           'status', status_veiculo) ORDER BY prefixo), '[]'::jsonb)
    INTO v_veics
    FROM public.veiculos
   WHERE id IN (COALESCE(v_v1,'00000000-0000-0000-0000-000000000000'::uuid),
                COALESCE(v_v2,'00000000-0000-0000-0000-000000000000'::uuid),
                COALESCE(v_v3,'00000000-0000-0000-0000-000000000000'::uuid));

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('homologacao', COALESCE(v_oport, v_v1), v_uid, 'cenario_gerado', 'cenario', p_cenario);

  RETURN jsonb_build_object(
    'cenario', p_cenario,
    'oportunidade_id', v_oport,
    'oportunidade_codigo', v_cod_op,
    'cliente_id', v_cliente,
    'veiculos', v_veics,
    'chamados', v_chs
  );
END $fn$;

REVOKE ALL ON FUNCTION public.gerar_cenario_homologacao(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gerar_cenario_homologacao(text) TO authenticated;