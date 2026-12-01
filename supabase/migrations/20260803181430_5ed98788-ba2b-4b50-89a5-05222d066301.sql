CREATE OR REPLACE FUNCTION public.iniciar_negociacao(p_cliente uuid, p_veiculos uuid[], p_prazo_entrega date DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_oport uuid;
  v_veiculo uuid;
  v_status public.veiculo_status;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil IS NULL OR v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode iniciar a negociação.';
  END IF;
  IF p_cliente IS NULL THEN RAISE EXCEPTION 'Informe o cliente.'; END IF;
  IF p_veiculos IS NULL OR array_length(p_veiculos, 1) IS NULL THEN
    RAISE EXCEPTION 'Informe ao menos um veículo.';
  END IF;

  FOREACH v_veiculo IN ARRAY p_veiculos LOOP
    SELECT status_veiculo INTO v_status FROM public.veiculos WHERE id = v_veiculo FOR UPDATE;
    IF v_status IS NULL THEN RAISE EXCEPTION 'Veículo não encontrado.'; END IF;
    IF v_status NOT IN ('DISPONIVEL','EM_NEGOCIACAO') THEN
      RAISE EXCEPTION 'Não é possível iniciar a negociação: o veículo está em "%".', v_status;
    END IF;

    v_oport := public.garantir_oportunidade(v_veiculo, p_cliente);

    INSERT INTO public.oportunidade_veiculos (oportunidade_id, veiculo_id)
    VALUES (v_oport, v_veiculo)
    ON CONFLICT (oportunidade_id, veiculo_id) DO NOTHING;

    IF v_status = 'DISPONIVEL' THEN
      UPDATE public.veiculos SET status_veiculo = 'EM_NEGOCIACAO' WHERE id = v_veiculo;
      INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
      VALUES ('veiculo', v_veiculo, v_uid, 'status_alterado', 'status_veiculo', 'DISPONIVEL', 'EM_NEGOCIACAO');
    END IF;
  END LOOP;

  IF p_prazo_entrega IS NOT NULL AND v_oport IS NOT NULL THEN
    UPDATE public.oportunidades SET prazo_entrega_prometido = p_prazo_entrega WHERE id = v_oport;
  END IF;

  RETURN v_oport;
END $function$;

REVOKE ALL ON FUNCTION public.iniciar_negociacao(uuid, uuid[], date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.iniciar_negociacao(uuid, uuid[], date) TO authenticated;

CREATE OR REPLACE FUNCTION public.solicitar_orcamento(p_veiculo uuid, p_observacoes text, p_prazo_desejado date, p_fotos jsonb DEFAULT '[]'::jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_codigo text;
  v_horas int;
  v_chamado uuid;
  v_ja_aberto uuid;
  v_status_atual public.veiculo_status;
  v_foto jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;

  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o perfil Comercial pode solicitar orçamento.';
  END IF;

  SELECT status_veiculo INTO v_status_atual FROM public.veiculos WHERE id = p_veiculo FOR UPDATE;
  IF v_status_atual IS NULL THEN RAISE EXCEPTION 'Veículo não encontrado.'; END IF;

  IF v_status_atual NOT IN ('DISPONIVEL','EM_NEGOCIACAO','ORCAMENTO_CONCLUIDO') THEN
    RAISE EXCEPTION 'Não é possível solicitar orçamento: o veículo está em "%". O orçamento só pode ser solicitado para veículo disponível, em negociação ou para reorçamento.', v_status_atual;
  END IF;

  SELECT id INTO v_ja_aberto FROM public.chamados
   WHERE veiculo_id = p_veiculo AND tipo='ORCAMENTO'
     AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO')
   LIMIT 1;
  IF v_ja_aberto IS NOT NULL THEN
    RAISE EXCEPTION 'Já existe um chamado de orçamento em aberto para este veículo (%).', v_ja_aberto;
  END IF;

  SELECT prazo_horas INTO v_horas FROM public.config_sla WHERE tipo_chamado='ORCAMENTO';
  v_codigo := public.proximo_codigo('CH');

  INSERT INTO public.chamados (codigo, veiculo_id, tipo, solicitante_id, status, aberto_em, prazo_sla, observacoes)
  VALUES (v_codigo, p_veiculo, 'ORCAMENTO', v_uid, 'ABERTO', now(),
          CASE WHEN v_horas IS NOT NULL THEN now() + make_interval(hours => v_horas) END,
          p_observacoes)
  RETURNING id INTO v_chamado;

  IF p_fotos IS NOT NULL THEN
    FOR v_foto IN SELECT * FROM jsonb_array_elements(p_fotos) LOOP
      INSERT INTO public.anexos (entidade_tipo, entidade_id, arquivo_url, tipo, legenda, data_captura, enviado_por)
      VALUES ('chamado', v_chamado, v_foto->>'url', 'FOTO', v_foto->>'legenda',
              COALESCE((v_foto->>'data_captura')::timestamptz, now()), v_uid);
    END LOOP;
  END IF;

  UPDATE public.veiculos SET status_veiculo = 'EM_ORCAMENTO' WHERE id = p_veiculo;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
  VALUES ('veiculo', p_veiculo, v_uid, 'orcamento_solicitado', 'status_veiculo', v_status_atual::text, 'EM_ORCAMENTO');

  RETURN v_chamado;
END $function$;

REVOKE ALL ON FUNCTION public.solicitar_orcamento(uuid, text, date, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.solicitar_orcamento(uuid, text, date, jsonb) TO authenticated;