-- 1) Escrita direta na trilha deixa de existir
DROP POLICY IF EXISTS "hist insert proprio" ON public.historico_auditoria;
REVOKE INSERT ON public.historico_auditoria FROM authenticated;
REVOKE INSERT ON public.historico_auditoria FROM anon;

-- 2) auditar() é o único caminho de escrita
CREATE OR REPLACE FUNCTION public.auditar(_ent_tipo text, _ent_id uuid, _acao text, _campo text, _antes text, _depois text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF _ent_tipo IS NULL OR _ent_id IS NULL OR _acao IS NULL THEN
    RAISE EXCEPTION 'Registro de auditoria incompleto.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.historico_auditoria h
     WHERE h.entidade_tipo = _ent_tipo AND h.entidade_id = _ent_id
       AND h.acao = _acao AND COALESCE(h.campo_alterado,'') = COALESCE(_campo,'')
       AND COALESCE(h.valor_novo,'') = COALESCE(_depois,'')
       AND h.criado_em >= now()
  ) THEN RETURN; END IF;

  INSERT INTO public.historico_auditoria
    (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
  VALUES (_ent_tipo, _ent_id, auth.uid(), _acao, _campo, _antes, _depois);
END $function$;

REVOKE ALL ON FUNCTION public.auditar(text, uuid, text, text, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.auditar(text, uuid, text, text, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.auditar(text, uuid, text, text, text, text) TO authenticated;

-- 4 e 5) reset de demonstração: nunca apaga a trilha e limpa o Storage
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
  v_arquivos int := 0;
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

  -- anexos: remove primeiro os objetos do Storage (nada de arquivo órfão com dado pessoal)
  CREATE TEMP TABLE _anexos_reset ON COMMIT DROP AS
    SELECT a.id, a.arquivo_url, coalesce(a.bucket, 'laudo-fotos') AS bucket
    FROM public.anexos a
    WHERE a.entidade_id = ANY(v_veic) OR a.entidade_id = ANY(v_cham)
       OR a.entidade_id = ANY(v_op) OR a.entidade_id = ANY(v_cli);
  SELECT count(*) INTO v_anexos FROM _anexos_reset;

  WITH removidos AS (
    DELETE FROM storage.objects o
    USING _anexos_reset r
    WHERE o.bucket_id = r.bucket
      AND o.name = regexp_replace(r.arquivo_url, '^.*/' || r.bucket || '/', '')
    RETURNING o.id
  )
  SELECT count(*) INTO v_arquivos FROM removidos;

  DELETE FROM public.anexos WHERE id IN (SELECT id FROM _anexos_reset);

  DELETE FROM public.notificacoes WHERE entidade_id = ANY(v_veic) OR entidade_id = ANY(v_cham)
    OR entidade_id = ANY(v_op) OR entidade_id = ANY(v_cli);

  -- a trilha de auditoria NUNCA é apagada

  -- detalhes do veículo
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
    'arquivos_storage', v_arquivos
  );

  PERFORM public.auditar('sistema', gen_random_uuid(), 'RESET_DEMONSTRACAO', 'registros_removidos',
    NULL, v_res::text);

  RETURN v_res;
END;
$function$;