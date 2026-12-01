CREATE OR REPLACE FUNCTION public.concluir_orcamento(p_orcamento uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_chamado uuid;
  v_veiculo uuid;
  v_status text;
  v_resp uuid;
  v_resp_nome text;
  v_n int;
  v_com numeric;
  v_man numeric;
  v_total numeric;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('manutencao','administrador') THEN
    RAISE EXCEPTION 'Apenas a Manutenção pode devolver o orçamento ao comercial.';
  END IF;

  SELECT chamado_id, veiculo_id, status, responsavel_id
    INTO v_chamado, v_veiculo, v_status, v_resp
    FROM public.orcamentos WHERE id = p_orcamento FOR UPDATE;
  IF v_veiculo IS NULL THEN RAISE EXCEPTION 'Orçamento não encontrado.'; END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Orçamento já concluído.'; END IF;

  IF v_resp IS NULL THEN
    RAISE EXCEPTION 'Informe o responsável técnico pela precificação antes de concluir o orçamento.';
  END IF;

  SELECT COUNT(*) INTO v_n FROM public.orcamento_itens WHERE orcamento_id = p_orcamento AND valor > 0;
  IF v_n = 0 THEN RAISE EXCEPTION 'Inclua ao menos um serviço com valor no orçamento.'; END IF;

  SELECT COALESCE(SUM(valor) FILTER (WHERE classificacao_custo = 'CUSTO_COMERCIAL'), 0),
         COALESCE(SUM(valor) FILTER (WHERE classificacao_custo = 'CUSTO_MANUTENCAO'), 0)
    INTO v_com, v_man
    FROM public.orcamento_itens WHERE orcamento_id = p_orcamento;
  v_total := v_com + v_man;

  SELECT COALESCE(nome_completo, nome, email) INTO v_resp_nome FROM public.profiles WHERE id = v_resp;

  UPDATE public.orcamentos
     SET status = 'CONCLUIDO',
         subtotal_custo_comercial = v_com,
         subtotal_custo_manutencao = v_man,
         valor_total = v_total,
         concluido_por = v_uid,
         concluido_em = now(),
         updated_at = now()
   WHERE id = p_orcamento;

  UPDATE public.veiculos
     SET custo_comercial_orcado = v_com,
         custo_manutencao_orcado = v_man,
         custo_preparacao_orcado = v_total,
         status_veiculo = CASE
           WHEN status_veiculo = 'EM_ORCAMENTO'
           THEN 'ORCAMENTO_CONCLUIDO'::veiculo_status
           ELSE status_veiculo
         END,
         updated_at = now()
   WHERE id = v_veiculo;

  IF v_chamado IS NOT NULL THEN
    UPDATE public.chamados SET status = 'CONCLUIDO', concluido_em = now() WHERE id = v_chamado;

    INSERT INTO public.comentarios (chamado_id, autor_id, texto)
    VALUES (v_chamado, v_uid,
      'Orçamento concluído e devolvido ao Comercial. Precificado por ' || COALESCE(v_resp_nome, '—') ||
      '. Custo comercial: R$ ' ||
      to_char(v_com, 'FM999G999G990D00') || ' · Custo manutenção: R$ ' ||
      to_char(v_man, 'FM999G999G990D00') || ' · Total: R$ ' || to_char(v_total, 'FM999G999G990D00') || '.');

    INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
    VALUES ('chamado', v_chamado, v_uid, 'conclusao', 'status', 'CONCLUIDO');
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('orcamento', p_orcamento, v_uid, 'conclusao', 'valor_total', v_total::text),
         ('orcamento', p_orcamento, v_uid, 'responsavel_precificacao', 'responsavel_id',
          COALESCE(v_resp_nome, v_resp::text)),
         ('veiculo', v_veiculo, v_uid, 'status', 'status_veiculo',
          (SELECT status_veiculo::text FROM public.veiculos WHERE id = v_veiculo));
END $function$;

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

  IF v_status_atual NOT IN ('DISPONIVEL','ORCAMENTO_CONCLUIDO') THEN
    RAISE EXCEPTION 'Não é possível solicitar orçamento: o veículo está em "%". O orçamento só pode ser solicitado para veículo disponível ou para reorçamento.', v_status_atual;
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

  UPDATE public.veiculos SET status_veiculo='EM_ORCAMENTO', updated_at=now() WHERE id = p_veiculo;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
  VALUES
    ('chamado', v_chamado, v_uid, 'criacao', 'tipo', NULL, 'ORCAMENTO'),
    ('veiculo', p_veiculo, v_uid, 'status', 'status_veiculo', v_status_atual::text, 'EM_ORCAMENTO');

  IF p_prazo_desejado IS NOT NULL THEN
    INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
    VALUES ('chamado', v_chamado, v_uid, 'prazo_desejado', 'prazo_desejado', p_prazo_desejado::text);
  END IF;

  RETURN v_chamado;
END $function$;