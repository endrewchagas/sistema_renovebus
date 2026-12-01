-- 1. Permitir a situação de rascunho de revisão
ALTER TABLE public.orcamentos DROP CONSTRAINT IF EXISTS orcamentos_situacao_versao_check;
ALTER TABLE public.orcamentos ADD CONSTRAINT orcamentos_situacao_versao_check
  CHECK (situacao_versao = ANY (ARRAY['VIGENTE'::text, 'EM_REVISAO'::text, 'SUPERADA'::text]));

-- 2. Solicitação de revisão de orçamento
CREATE OR REPLACE FUNCTION public.solicitar_revisao_orcamento(
  p_veiculo uuid,
  p_motivo motivo_revisao_orcamento,
  p_descricao text,
  p_itens uuid[] DEFAULT NULL,
  p_confirmar_contrato boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_nome text;
  v_vig uuid;
  v_versao integer;
  v_prefixo text;
  v_placa text;
  v_oportunidade uuid;
  v_chamado uuid;
  v_novo uuid;
  v_motivo_label text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  IF NOT public.tem_perfil(ARRAY['comercial','gerente_comercial','administrador']::app_perfil[]) THEN
    RAISE EXCEPTION 'Apenas o Comercial pode solicitar atualização de orçamento.';
  END IF;

  IF p_descricao IS NULL OR btrim(p_descricao) = '' THEN
    RAISE EXCEPTION 'Descreva o motivo da revisão.';
  END IF;

  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  SELECT COALESCE(nome_completo, nome, email, '—') INTO v_nome FROM public.profiles WHERE id = v_uid;

  SELECT prefixo_frota, placa INTO v_prefixo, v_placa FROM public.veiculos WHERE id = p_veiculo FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Veículo não encontrado.'; END IF;

  -- orçamento vigente concluído
  SELECT id, versao INTO v_vig, v_versao
    FROM public.orcamentos
   WHERE veiculo_id = p_veiculo AND situacao_versao = 'VIGENTE' AND status = 'CONCLUIDO'
   ORDER BY versao DESC LIMIT 1
   FOR UPDATE;
  IF v_vig IS NULL THEN
    RAISE EXCEPTION 'Este veículo não tem orçamento concluído para revisar.';
  END IF;

  -- chamado de orçamento ou revisão em aberto
  IF EXISTS (
    SELECT 1 FROM public.chamados
     WHERE veiculo_id = p_veiculo
       AND tipo IN ('ORCAMENTO','ORCAMENTO_REVISAO')
       AND status NOT IN ('CONCLUIDO','CANCELADO')
  ) THEN
    RAISE EXCEPTION 'Já existe um chamado de orçamento em aberto para este veículo.';
  END IF;

  -- preparação já concluída
  IF EXISTS (
    SELECT 1 FROM public.chamados
     WHERE veiculo_id = p_veiculo AND tipo = 'PREPARACAO' AND status = 'CONCLUIDO'
  ) THEN
    RAISE EXCEPTION 'Preparação já concluída; o caminho é o registro de divergência';
  END IF;

  -- contrato concluído exige confirmação explícita
  v_oportunidade := public.oportunidade_do_veiculo(p_veiculo);
  IF v_oportunidade IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.chamados
     WHERE oportunidade_id = v_oportunidade AND tipo = 'CONTRATO' AND status = 'CONCLUIDO'
  ) THEN
    IF NOT p_confirmar_contrato THEN
      RAISE EXCEPTION 'Contrato já concluído: a revisão altera o custo, não o preço contratado. É necessária confirmação do Gerente Comercial.';
    END IF;
    IF v_perfil NOT IN ('gerente_comercial','administrador') THEN
      RAISE EXCEPTION 'Somente o Gerente Comercial ou o Administrador podem confirmar a revisão com contrato concluído.';
    END IF;
  END IF;

  v_motivo_label := replace(initcap(replace(p_motivo::text, '_', ' ')), 'Nao', 'não');

  -- chamado de revisão para a Manutenção
  INSERT INTO public.chamados (codigo, veiculo_id, oportunidade_id, tipo, escopo, solicitante_id, status, observacoes)
  VALUES (public.proximo_codigo('CH'), p_veiculo, v_oportunidade, 'ORCAMENTO_REVISAO', 'VEICULO',
          v_uid, 'ABERTO',
          'Revisão de orçamento (v' || v_versao::text || ' → v' || (v_versao + 1)::text || '). Motivo: '
          || v_motivo_label || '. ' || btrim(p_descricao))
  RETURNING id INTO v_chamado;

  -- nova versão em rascunho; a anterior segue VIGENTE até a conclusão
  INSERT INTO public.orcamentos (
    chamado_id, veiculo_id, data_orcamento, status, versao, situacao_versao,
    orcamento_anterior_id, motivo_revisao, descricao_motivo, solicitado_por_id, solicitado_em
  )
  VALUES (v_chamado, p_veiculo, current_date, 'RASCUNHO', v_versao + 1, 'EM_REVISAO',
          v_vig, p_motivo, btrim(p_descricao), v_uid, now())
  RETURNING id INTO v_novo;

  -- herda os itens da versão vigente
  INSERT INTO public.orcamento_itens (orcamento_id, tipo_servico, classificacao_custo, valor, observacao)
  SELECT v_novo, i.tipo_servico, i.classificacao_custo, i.valor,
         CASE WHEN p_itens IS NOT NULL AND i.id = ANY (p_itens)
              THEN btrim(COALESCE(i.observacao || ' · ', '') || '[Revisar — indicado pelo Comercial]')
              ELSE i.observacao END
    FROM public.orcamento_itens i
   WHERE i.orcamento_id = v_vig;

  INSERT INTO public.comentarios (chamado_id, autor_id, texto)
  VALUES (v_chamado, v_uid,
    'Revisão solicitada por ' || v_nome || '. Motivo: ' || v_motivo_label || '. ' || btrim(p_descricao)
    || CASE WHEN p_itens IS NOT NULL AND array_length(p_itens, 1) > 0
            THEN ' Itens indicados para revisão: ' || array_length(p_itens, 1)::text || '.'
            ELSE '' END);

  PERFORM public.auditar('orcamento', v_novo, 'solicitacao_revisao', 'motivo_revisao', NULL,
                         v_motivo_label || ' — ' || btrim(p_descricao));
  PERFORM public.auditar('veiculo', p_veiculo, 'solicitacao_revisao_orcamento', 'orcamento',
                         'v' || v_versao::text, 'v' || (v_versao + 1)::text);

  PERFORM public.notificar_perfis(
    ARRAY['manutencao']::app_perfil[],
    'orcamento_revisao',
    'Revisão de orçamento solicitada',
    'Veículo ' || COALESCE(v_prefixo, v_placa, '—') || ' · Motivo: ' || v_motivo_label || '. ' || btrim(p_descricao),
    'chamado', v_chamado, '/chamados/' || v_chamado::text, v_uid);

  RETURN v_chamado;
END $function$;

REVOKE ALL ON FUNCTION public.solicitar_revisao_orcamento(uuid, motivo_revisao_orcamento, text, uuid[], boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.solicitar_revisao_orcamento(uuid, motivo_revisao_orcamento, text, uuid[], boolean) TO authenticated;