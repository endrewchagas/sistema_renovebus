CREATE OR REPLACE FUNCTION public.resetar_dados_demonstracao(p_confirmacao text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_veic uuid[];
  v_op uuid[];
  v_cli uuid[];
  v_cham uuid[];
  v_orc uuid[];
  v_res jsonb;
  v_anexos int := 0;
  v_arquivos jsonb := '[]'::jsonb;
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

  -- Coleta os anexos antes de apagar vínculos e registros públicos.
  -- O caminho retornado é sempre relativo ao bucket, como esperado pela Storage API.
  CREATE TEMP TABLE _anexos_reset ON COMMIT DROP AS
    WITH alvo AS (
      SELECT DISTINCT a.id, coalesce(a.bucket, 'laudo-fotos') AS bucket, a.arquivo_url AS bruto
      FROM public.anexos a
      WHERE a.arquivo_url IS NOT NULL
        AND (
          a.entidade_id = ANY(v_veic)
          OR a.entidade_id = ANY(v_cham)
          OR a.entidade_id = ANY(v_op)
          OR a.entidade_id = ANY(v_cli)
          OR a.id IN (
            SELECT eia.anexo_id
            FROM public.embarcado_item_anexos eia
            JOIN public.embarcado_itens ei ON ei.id = eia.embarcado_item_id
            WHERE ei.chamado_id = ANY(v_cham)
          )
          OR a.id IN (
            SELECT oia.anexo_id
            FROM public.orcamento_item_anexos oia
            JOIN public.orcamento_itens oi ON oi.id = oia.orcamento_item_id
            WHERE oi.orcamento_id = ANY(v_orc)
          )
        )
    )
    SELECT
      id,
      bucket,
      bruto,
      CASE
        WHEN bruto LIKE 'http%' AND position('/' || bucket || '/' IN bruto) > 0
          THEN split_part(bruto, '/' || bucket || '/', 2)
        WHEN bruto LIKE 'http%' AND position('/object/public/' || bucket || '/' IN bruto) > 0
          THEN split_part(bruto, '/object/public/' || bucket || '/', 2)
        WHEN bruto LIKE 'http%' AND position('/object/sign/' || bucket || '/' IN bruto) > 0
          THEN split_part(split_part(bruto, '/object/sign/' || bucket || '/', 2), '?', 1)
        ELSE regexp_replace(split_part(bruto, '?', 1), '^/+', '')
      END AS caminho
    FROM alvo;

  SELECT count(*) INTO v_anexos FROM _anexos_reset;
  SELECT coalesce(jsonb_agg(jsonb_build_object('bucket', bucket, 'path', caminho, 'arquivo_url', bruto) ORDER BY bucket, caminho), '[]'::jsonb)
    INTO v_arquivos
  FROM _anexos_reset
  WHERE coalesce(caminho, '') <> '';

  -- 1) zera referências para os orçamentos que serão apagados
  UPDATE public.veiculos SET preco_orcamento_id = NULL
   WHERE preco_orcamento_id = ANY(v_orc) OR id = ANY(v_veic);
  UPDATE public.aprovacoes SET orcamento_id = NULL
   WHERE orcamento_id = ANY(v_orc);
  UPDATE public.orcamentos SET orcamento_anterior_id = NULL
   WHERE orcamento_anterior_id = ANY(v_orc);

  -- 2) anexos de itens
  DELETE FROM public.embarcado_item_anexos WHERE embarcado_item_id IN (
    SELECT id FROM public.embarcado_itens WHERE chamado_id = ANY(v_cham));
  DELETE FROM public.orcamento_item_anexos WHERE orcamento_item_id IN (
    SELECT id FROM public.orcamento_itens WHERE orcamento_id = ANY(v_orc));

  -- 3) itens e listas dos chamados
  DELETE FROM public.embarcado_itens WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.orcamento_itens WHERE orcamento_id = ANY(v_orc);
  DELETE FROM public.entrega_checklist_itens WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.contrato_docs_itens WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.documentacao_itens WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.debitos_itens WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.preparacao_itens WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.prep_data_prevista_historico WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.transferencia_alertas WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.comentarios WHERE chamado_id = ANY(v_cham);

  -- 4) registros satélite dos chamados
  DELETE FROM public.chamado_embarcados_info WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.chamado_preparacao_info WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.chamado_contrato_info WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.chamado_multas_info WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.chamado_transferencia_info WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.chamado_nf_info WHERE chamado_id = ANY(v_cham);
  DELETE FROM public.chamado_entrega_info WHERE chamado_id = ANY(v_cham);

  -- 5) orçamentos
  DELETE FROM public.orcamentos WHERE id = ANY(v_orc);

  -- 6) financeiro, aprovações e eventos
  DELETE FROM public.recebimentos WHERE veiculo_id = ANY(v_veic) OR chamado_id = ANY(v_cham)
    OR oportunidade_id = ANY(v_op);
  DELETE FROM public.aprovacoes WHERE veiculo_id = ANY(v_veic) OR oportunidade_id = ANY(v_op);
  DELETE FROM public.venda_eventos WHERE veiculo_id = ANY(v_veic);

  -- 7) chamados
  DELETE FROM public.chamados WHERE id = ANY(v_cham);

  -- 8) oportunidades
  DELETE FROM public.oportunidade_veiculos WHERE oportunidade_id = ANY(v_op) OR veiculo_id = ANY(v_veic);
  DELETE FROM public.oportunidades WHERE id = ANY(v_op);

  -- 9) clientes
  DELETE FROM public.cliente_interacoes WHERE cliente_id = ANY(v_cli);
  DELETE FROM public.cliente_interesses WHERE cliente_id = ANY(v_cli) OR veiculo_id = ANY(v_veic);
  DELETE FROM public.clientes WHERE id = ANY(v_cli);

  -- 10) anexos públicos: não toca em storage.objects; apenas remove as linhas públicas.
  DELETE FROM public.anexos WHERE id IN (SELECT id FROM _anexos_reset);

  DELETE FROM public.notificacoes WHERE entidade_id = ANY(v_veic) OR entidade_id = ANY(v_cham)
    OR entidade_id = ANY(v_op) OR entidade_id = ANY(v_cli);

  -- a trilha de auditoria NUNCA é apagada

  -- 11) satélites do veículo e veículos
  DELETE FROM public.veiculo_comercial WHERE veiculo_id = ANY(v_veic);
  DELETE FROM public.veiculo_diretoria WHERE veiculo_id = ANY(v_veic);
  DELETE FROM public.veiculo_documentacao WHERE veiculo_id = ANY(v_veic);
  DELETE FROM public.veiculo_financeiro WHERE veiculo_id = ANY(v_veic);
  DELETE FROM public.veiculo_manutencao WHERE veiculo_id = ANY(v_veic);
  DELETE FROM public.veiculo_multas_debitos WHERE veiculo_id = ANY(v_veic);

  DELETE FROM public.veiculos WHERE id = ANY(v_veic);

  v_res := jsonb_build_object(
    'veiculos', coalesce(array_length(v_veic, 1), 0),
    'chamados', coalesce(array_length(v_cham, 1), 0),
    'orcamentos', coalesce(array_length(v_orc, 1), 0),
    'oportunidades', coalesce(array_length(v_op, 1), 0),
    'clientes', coalesce(array_length(v_cli, 1), 0),
    'anexos', v_anexos,
    'arquivos_storage', jsonb_array_length(v_arquivos),
    'arquivos', v_arquivos
  );

  PERFORM public.auditar('sistema', gen_random_uuid(), 'RESET_DEMONSTRACAO', 'registros_removidos',
    NULL, (v_res - 'arquivos')::text);

  RETURN v_res;
END;
$function$;