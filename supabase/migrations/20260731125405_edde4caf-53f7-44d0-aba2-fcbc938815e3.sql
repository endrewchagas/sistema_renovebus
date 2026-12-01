ALTER TABLE public.orcamentos
  ADD COLUMN IF NOT EXISTS concluido_por uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS concluido_em timestamptz;

CREATE OR REPLACE FUNCTION public.abrir_orcamento(p_chamado uuid)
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
  v_status chamado_status;
  v_orcamento uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('manutencao','administrador') THEN
    RAISE EXCEPTION 'Apenas a Manutenção pode abrir o orçamento.';
  END IF;

  SELECT veiculo_id, tipo, status INTO v_veiculo, v_tipo, v_status
    FROM public.chamados WHERE id = p_chamado FOR UPDATE;
  IF v_veiculo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_tipo <> 'ORCAMENTO' THEN RAISE EXCEPTION 'Orçamento disponível apenas para chamados de orçamento.'; END IF;
  IF v_status IN ('CONCLUIDO','CANCELADO') THEN RAISE EXCEPTION 'Chamado já encerrado.'; END IF;

  SELECT id INTO v_orcamento FROM public.orcamentos WHERE chamado_id = p_chamado LIMIT 1;
  IF v_orcamento IS NOT NULL THEN RETURN v_orcamento; END IF;

  INSERT INTO public.orcamentos (chamado_id, veiculo_id, responsavel_id, data_orcamento, status)
  VALUES (p_chamado, v_veiculo, NULL, current_date, 'RASCUNHO')
  RETURNING id INTO v_orcamento;

  UPDATE public.chamados
     SET status = CASE WHEN status = 'ABERTO' THEN 'EM_ANDAMENTO'::chamado_status ELSE status END,
         responsavel_id = COALESCE(responsavel_id, v_uid)
   WHERE id = p_chamado;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('orcamento', v_orcamento, v_uid, 'criacao', 'status', 'RASCUNHO'),
         ('chamado', p_chamado, v_uid, 'status', 'status', 'EM_ANDAMENTO');

  RETURN v_orcamento;
END $function$;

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
         status_veiculo = 'ORCAMENTO_CONCLUIDO',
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
         ('veiculo', v_veiculo, v_uid, 'status', 'status_veiculo', 'ORCAMENTO_CONCLUIDO');
END $function$;