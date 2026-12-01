CREATE OR REPLACE FUNCTION public.decidir_aprovacao(p_aprovacao uuid, p_decisao text, p_comentario text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_nivel aprovacao_nivel;
  v_veiculo uuid;
  v_solicitante uuid;
  v_decisao_atual aprovacao_decisao;
  v_novo_status veiculo_status;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  IF p_comentario IS NULL OR btrim(p_comentario) = '' THEN
    RAISE EXCEPTION 'Comentário é obrigatório na decisão.';
  END IF;
  IF p_decisao NOT IN ('APROVADO','REPROVADO') THEN RAISE EXCEPTION 'Decisão inválida.'; END IF;

  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  SELECT nivel, veiculo_id, decisao, solicitante_id
    INTO v_nivel, v_veiculo, v_decisao_atual, v_solicitante
    FROM public.aprovacoes WHERE id = p_aprovacao FOR UPDATE;
  IF v_nivel IS NULL THEN RAISE EXCEPTION 'Solicitação não encontrada.'; END IF;
  IF v_decisao_atual <> 'PENDENTE' THEN RAISE EXCEPTION 'Solicitação já decidida.'; END IF;

  IF v_solicitante = v_uid AND v_perfil <> 'administrador' THEN
    RAISE EXCEPTION 'Quem solicitou a aprovação não pode decidi-la. Encaminhe ao nível superior.';
  END IF;

  IF v_perfil <> 'administrador' THEN
    IF v_nivel = 'GERENTE' AND v_perfil NOT IN ('gerente_comercial','diretoria') THEN
      RAISE EXCEPTION 'Apenas Gerente Comercial ou Diretoria podem decidir esta solicitação.';
    END IF;
    IF v_nivel = 'DIRETORIA' AND v_perfil <> 'diretoria' THEN
      RAISE EXCEPTION 'Apenas a Diretoria pode decidir esta solicitação.';
    END IF;
  END IF;

  UPDATE public.aprovacoes
     SET decisao = p_decisao::aprovacao_decisao, aprovador_id = v_uid,
         decidido_em = now(), comentario_decisao = p_comentario
   WHERE id = p_aprovacao;

  v_novo_status := CASE WHEN p_decisao = 'APROVADO' THEN 'EM_NEGOCIACAO'::veiculo_status
                        ELSE 'ORCAMENTO_CONCLUIDO'::veiculo_status END;

  IF v_veiculo IS NOT NULL THEN
    UPDATE public.veiculos SET status_veiculo = v_novo_status, updated_at = now() WHERE id = v_veiculo;
    INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
    VALUES ('veiculo', v_veiculo, v_uid, 'decisao_aprovacao', 'status_veiculo', 'AGUARDANDO_APROVACAO', v_novo_status::text);
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
  VALUES ('aprovacao', p_aprovacao, v_uid, 'decisao', 'decisao', 'PENDENTE', p_decisao || ' - ' || p_comentario);
END $function$;

REVOKE ALL ON FUNCTION public.decidir_aprovacao(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decidir_aprovacao(uuid, text, text) TO authenticated;