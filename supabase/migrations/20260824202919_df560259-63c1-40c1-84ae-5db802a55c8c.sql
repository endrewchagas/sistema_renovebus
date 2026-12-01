CREATE OR REPLACE FUNCTION public.concluir_retirada_embarcados(p_chamado uuid, p_comentario text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_tipo chamado_tipo; v_status chamado_status; v_veiculo uuid; v_solicitante uuid; v_codigo text;
  v_info public.chamado_embarcados_info%ROWTYPE;
  v_n int; v_pend int;
  v_resumo text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  IF NOT public.tem_perfil(ARRAY['manutencao','administrador']::app_perfil[]) THEN
    RAISE EXCEPTION 'Apenas a Manutenção pode concluir a retirada de equipamentos embarcados.';
  END IF;

  SELECT tipo, status, veiculo_id, solicitante_id, codigo
    INTO v_tipo, v_status, v_veiculo, v_solicitante, v_codigo
    FROM public.chamados WHERE id = p_chamado FOR UPDATE;
  IF v_tipo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_tipo <> 'RETIRADA_EMBARCADOS' THEN
    RAISE EXCEPTION 'Este chamado não é de retirada de equipamentos embarcados.';
  END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Chamado já concluído.'; END IF;

  SELECT * INTO v_info FROM public.chamado_embarcados_info WHERE chamado_id = p_chamado;
  IF v_info.chamado_id IS NULL THEN
    RAISE EXCEPTION 'Dados da retirada não encontrados. Preencha a ficha antes de concluir.';
  END IF;
  IF v_info.data_retirada IS NULL THEN RAISE EXCEPTION 'Informe a data da retirada.'; END IF;
  IF v_info.responsavel_tecnico_id IS NULL THEN RAISE EXCEPTION 'Informe o responsável técnico pela retirada.'; END IF;

  SELECT COUNT(*) INTO v_n FROM public.embarcado_itens WHERE chamado_id = p_chamado;

  IF COALESCE(v_info.sem_equipamento_embarcado, false) THEN
    IF COALESCE(btrim(v_info.justificativa_sem_equipamento), '') = '' THEN
      RAISE EXCEPTION 'Justifique por que o veículo não possuía equipamento embarcado.';
    END IF;
  ELSE
    IF v_n = 0 THEN
      RAISE EXCEPTION 'Nenhum equipamento listado. Inclua os equipamentos ou marque que o veículo não possuía equipamento embarcado.';
    END IF;

    SELECT COUNT(*) INTO v_pend FROM public.embarcado_itens
      WHERE chamado_id = p_chamado AND retirado = true
        AND COALESCE(btrim(identificacao), '') = '';
    IF v_pend > 0 THEN RAISE EXCEPTION 'Existem % equipamento(s) retirado(s) sem identificação.', v_pend; END IF;

    SELECT COUNT(*) INTO v_pend FROM public.embarcado_itens
      WHERE chamado_id = p_chamado AND retirado = true AND destino IS NULL;
    IF v_pend > 0 THEN RAISE EXCEPTION 'Existem % equipamento(s) retirado(s) sem destino informado.', v_pend; END IF;

    SELECT COUNT(*) INTO v_pend FROM public.embarcado_itens i
      WHERE i.chamado_id = p_chamado AND i.retirado = true
        AND NOT EXISTS (SELECT 1 FROM public.embarcado_item_anexos a WHERE a.embarcado_item_id = i.id);
    IF v_pend > 0 THEN RAISE EXCEPTION 'Existem % equipamento(s) retirado(s) sem evidência fotográfica.', v_pend; END IF;

    SELECT COUNT(*) INTO v_pend FROM public.embarcado_itens
      WHERE chamado_id = p_chamado AND retirado = false
        AND COALESCE(btrim(justificativa_nao_retirado), '') = '';
    IF v_pend > 0 THEN RAISE EXCEPTION 'Existem % equipamento(s) não retirado(s) sem justificativa.', v_pend; END IF;
  END IF;

  UPDATE public.chamados
     SET status = 'CONCLUIDO'::chamado_status, concluido_em = now()
   WHERE id = p_chamado;

  IF COALESCE(v_info.sem_equipamento_embarcado, false) THEN
    v_resumo := 'Veículo sem equipamento embarcado. ' || COALESCE(v_info.justificativa_sem_equipamento, '');
  ELSE
    SELECT string_agg(
             COALESCE(t.nome, 'Equipamento') ||
             CASE WHEN i.retirado THEN ' — retirado (' || COALESCE(i.destino::text, 'sem destino') || ')'
                  ELSE ' — não retirado' END,
             '; ' ORDER BY t.ordem NULLS LAST, t.nome NULLS LAST)
      INTO v_resumo
      FROM public.embarcado_itens i
      LEFT JOIN public.tipos_equipamento_embarcado t ON t.id = i.tipo_equipamento_id
     WHERE i.chamado_id = p_chamado;
  END IF;

  PERFORM public.auditar(
    'chamado', p_chamado, 'CONCLUSAO', 'status', v_status::text, 'CONCLUIDO'
  );

  IF v_solicitante IS NOT NULL THEN
    PERFORM public.notificar(
      v_solicitante,
      'CHAMADO_CONCLUIDO',
      'Retirada de embarcados concluída',
      'Chamado ' || COALESCE(v_codigo, '') || ': ' || COALESCE(v_resumo, 'sem itens') ||
        CASE WHEN COALESCE(btrim(p_comentario), '') = '' THEN '' ELSE ' · ' || btrim(p_comentario) END,
      'chamado', p_chamado, '/chamados/' || p_chamado::text
    );
  END IF;

  IF COALESCE(btrim(p_comentario), '') <> '' THEN
    INSERT INTO public.comentarios (chamado_id, autor_id, texto)
    VALUES (p_chamado, v_uid, btrim(p_comentario));
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.concluir_retirada_embarcados(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.concluir_retirada_embarcados(uuid, text) TO authenticated;