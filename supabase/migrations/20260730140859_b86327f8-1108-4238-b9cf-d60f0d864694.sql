-- 1. Marcar veículo como demonstração
CREATE OR REPLACE FUNCTION public.marcar_veiculo_demonstracao(p_veiculo uuid, p_valor boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_antes boolean;
BEGIN
  IF NOT public.tem_perfil(ARRAY['administrador']::app_perfil[]) THEN
    RAISE EXCEPTION 'Apenas o perfil Administrador pode marcar veículos de demonstração.';
  END IF;

  SELECT demonstracao INTO v_antes FROM public.veiculos WHERE id = p_veiculo;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Veículo não encontrado.';
  END IF;

  UPDATE public.veiculos SET demonstracao = p_valor, updated_at = now() WHERE id = p_veiculo;

  PERFORM public.auditar('veiculo', p_veiculo, 'MARCACAO_DEMONSTRACAO', 'demonstracao',
    v_antes::text, p_valor::text);
END;
$$;

REVOKE ALL ON FUNCTION public.marcar_veiculo_demonstracao(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.marcar_veiculo_demonstracao(uuid, boolean) TO authenticated;

-- 2. Prévia da limpeza
CREATE OR REPLACE FUNCTION public.previa_reset_demonstracao()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_res jsonb;
BEGIN
  IF NOT public.tem_perfil(ARRAY['administrador']::app_perfil[]) THEN
    RAISE EXCEPTION 'Apenas o perfil Administrador pode consultar a prévia de limpeza.';
  END IF;

  WITH veic AS (
    SELECT id FROM public.veiculos WHERE demonstracao
  ),
  op_teste AS (
    SELECT o.id
    FROM public.oportunidades o
    WHERE EXISTS (SELECT 1 FROM public.oportunidade_veiculos ov WHERE ov.oportunidade_id = o.id)
      AND NOT EXISTS (
        SELECT 1 FROM public.oportunidade_veiculos ov
        JOIN public.veiculos v ON v.id = ov.veiculo_id
        WHERE ov.oportunidade_id = o.id AND NOT v.demonstracao
      )
  ),
  op_mista AS (
    SELECT o.id, o.codigo
    FROM public.oportunidades o
    WHERE EXISTS (
        SELECT 1 FROM public.oportunidade_veiculos ov
        JOIN public.veiculos v ON v.id = ov.veiculo_id
        WHERE ov.oportunidade_id = o.id AND v.demonstracao
      )
      AND EXISTS (
        SELECT 1 FROM public.oportunidade_veiculos ov
        JOIN public.veiculos v ON v.id = ov.veiculo_id
        WHERE ov.oportunidade_id = o.id AND NOT v.demonstracao
      )
  ),
  cli_teste AS (
    SELECT c.id
    FROM public.clientes c
    WHERE (
        EXISTS (SELECT 1 FROM public.cliente_interesses ci WHERE ci.cliente_id = c.id)
        OR EXISTS (SELECT 1 FROM public.oportunidades o JOIN op_teste t ON t.id = o.id
                   WHERE o.cliente_nome = c.nome)
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.cliente_interesses ci
        JOIN public.veiculos v ON v.id = ci.veiculo_id
        WHERE ci.cliente_id = c.id AND NOT v.demonstracao
      )
  ),
  cham AS (
    SELECT id FROM public.chamados
    WHERE veiculo_id IN (SELECT id FROM veic)
       OR oportunidade_id IN (SELECT id FROM op_teste)
  )
  SELECT jsonb_build_object(
    'veiculos', (SELECT count(*) FROM veic),
    'chamados', (SELECT count(*) FROM cham),
    'orcamentos', (SELECT count(*) FROM public.orcamentos WHERE veiculo_id IN (SELECT id FROM veic) OR chamado_id IN (SELECT id FROM cham)),
    'oportunidades', (SELECT count(*) FROM op_teste),
    'clientes', (SELECT count(*) FROM cli_teste),
    'recebimentos', (SELECT count(*) FROM public.recebimentos WHERE veiculo_id IN (SELECT id FROM veic) OR chamado_id IN (SELECT id FROM cham)),
    'aprovacoes', (SELECT count(*) FROM public.aprovacoes WHERE veiculo_id IN (SELECT id FROM veic) OR oportunidade_id IN (SELECT id FROM op_teste)),
    'anexos', (SELECT count(*) FROM public.anexos WHERE entidade_id IN (SELECT id FROM veic) OR entidade_id IN (SELECT id FROM cham) OR entidade_id IN (SELECT id FROM op_teste)),
    'auditoria', (SELECT count(*) FROM public.historico_auditoria WHERE entidade_id IN (SELECT id FROM veic) OR entidade_id IN (SELECT id FROM cham) OR entidade_id IN (SELECT id FROM op_teste) OR entidade_id IN (SELECT id FROM cli_teste)),
    'oportunidades_bloqueadas', COALESCE((SELECT jsonb_agg(codigo) FROM op_mista), '[]'::jsonb)
  ) INTO v_res;

  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.previa_reset_demonstracao() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.previa_reset_demonstracao() TO authenticated;

-- 3. Reset dos dados de demonstração
CREATE OR REPLACE FUNCTION public.resetar_dados_demonstracao(p_confirmacao text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_veic uuid[];
  v_op uuid[];
  v_cli uuid[];
  v_cham uuid[];
  v_orc uuid[];
  v_res jsonb;
BEGIN
  IF NOT public.tem_perfil(ARRAY['administrador']::app_perfil[]) THEN
    RAISE EXCEPTION 'Apenas o perfil Administrador pode apagar os dados de teste.';
  END IF;
  IF coalesce(p_confirmacao, '') <> 'APAGAR TESTES' THEN
    RAISE EXCEPTION 'Confirmação inválida. Digite APAGAR TESTES para continuar.';
  END IF;

  SELECT coalesce(array_agg(id), '{}') INTO v_veic FROM public.veiculos WHERE demonstracao;

  SELECT coalesce(array_agg(o.id), '{}') INTO v_op
  FROM public.oportunidades o
  WHERE EXISTS (SELECT 1 FROM public.oportunidade_veiculos ov WHERE ov.oportunidade_id = o.id)
    AND NOT EXISTS (
      SELECT 1 FROM public.oportunidade_veiculos ov
      JOIN public.veiculos v ON v.id = ov.veiculo_id
      WHERE ov.oportunidade_id = o.id AND NOT v.demonstracao
    );

  SELECT coalesce(array_agg(c.id), '{}') INTO v_cli
  FROM public.clientes c
  WHERE (
      EXISTS (SELECT 1 FROM public.cliente_interesses ci WHERE ci.cliente_id = c.id)
      OR EXISTS (SELECT 1 FROM public.oportunidades o
                 WHERE o.id = ANY(v_op) AND o.cliente_nome = c.nome)
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.cliente_interesses ci
      JOIN public.veiculos v ON v.id = ci.veiculo_id
      WHERE ci.cliente_id = c.id AND NOT v.demonstracao
    );

  SELECT coalesce(array_agg(id), '{}') INTO v_cham
  FROM public.chamados
  WHERE veiculo_id = ANY(v_veic) OR oportunidade_id = ANY(v_op);

  SELECT coalesce(array_agg(id), '{}') INTO v_orc
  FROM public.orcamentos
  WHERE veiculo_id = ANY(v_veic) OR chamado_id = ANY(v_cham);

  v_res := jsonb_build_object(
    'veiculos', coalesce(array_length(v_veic, 1), 0),
    'chamados', coalesce(array_length(v_cham, 1), 0),
    'orcamentos', coalesce(array_length(v_orc, 1), 0),
    'oportunidades', coalesce(array_length(v_op, 1), 0),
    'clientes', coalesce(array_length(v_cli, 1), 0)
  );

  -- orçamentos
  DELETE FROM public.orcamento_item_anexos WHERE orcamento_item_id IN (
    SELECT id FROM public.orcamento_itens WHERE orcamento_id = ANY(v_orc));
  DELETE FROM public.orcamento_itens WHERE orcamento_id = ANY(v_orc);
  DELETE FROM public.orcamentos WHERE id = ANY(v_orc);

  -- apoio dos chamados
  DELETE FROM public.chamado_preparacao_info WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.chamado_contrato_info WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.chamado_multas_info WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.chamado_transferencia_info WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.transferencia_alertas WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.contrato_docs_itens WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.documentacao_itens WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.debitos_itens WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.preparacao_itens WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.prep_data_prevista_historico WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.comentarios WHERE chamado_id = ANY(v_cham);

  -- financeiro e aprovações
  DELETE FROM public.recebimentos WHERE veiculo_id = ANY(v_veic) OR chamado_id = ANY(v_cham);
  DELETE FROM public.aprovacoes WHERE veiculo_id = ANY(v_veic) OR oportunidade_id = ANY(v_op);

  -- eventos
  DELETE FROM public.venda_eventos WHERE veiculo_id = ANY(v_veic);

  -- chamados
  DELETE FROM public.chamados WHERE id = ANY(v_cham);

  -- oportunidades
  DELETE FROM public.oportunidade_veiculos WHERE oportunidade_id = ANY(v_op) OR veiculo_id = ANY(v_veic);
  DELETE FROM public.oportunidades WHERE id = ANY(v_op);

  -- clientes
  DELETE FROM public.cliente_interacoes WHERE cliente_id = ANY(v_cli);
  DELETE FROM public.cliente_interesses WHERE cliente_id = ANY(v_cli) OR veiculo_id = ANY(v_veic);
  DELETE FROM public.clientes WHERE id = ANY(v_cli);

  -- anexos, notificações e auditoria das entidades apagadas
  DELETE FROM public.anexos WHERE entidade_id = ANY(v_veic) OR entidade_id = ANY(v_cham)
    OR entidade_id = ANY(v_op) OR entidade_id = ANY(v_cli);
  DELETE FROM public.notificacoes WHERE entidade_id = ANY(v_veic) OR entidade_id = ANY(v_cham)
    OR entidade_id = ANY(v_op) OR entidade_id = ANY(v_cli);
  DELETE FROM public.historico_auditoria WHERE entidade_id = ANY(v_veic) OR entidade_id = ANY(v_cham)
    OR entidade_id = ANY(v_op) OR entidade_id = ANY(v_cli);

  -- detalhes do veículo
  DELETE FROM public.veiculo_comercial WHERE veiculo_id = ANY(v_veic);
  DELETE FROM public.veiculo_diretoria WHERE veiculo_id = ANY(v_veic);
  DELETE FROM public.veiculo_documentacao WHERE veiculo_id = ANY(v_veic);
  DELETE FROM public.veiculo_financeiro WHERE veiculo_id = ANY(v_veic);
  DELETE FROM public.veiculo_manutencao WHERE veiculo_id = ANY(v_veic);
  DELETE FROM public.veiculo_multas_debitos WHERE veiculo_id = ANY(v_veic);

  DELETE FROM public.veiculos WHERE id = ANY(v_veic);

  PERFORM public.auditar('sistema', gen_random_uuid(), 'RESET_DEMONSTRACAO', 'registros_removidos',
    NULL, v_res::text);

  RETURN v_res;
END;
$$;

REVOKE ALL ON FUNCTION public.resetar_dados_demonstracao(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resetar_dados_demonstracao(text) TO authenticated;