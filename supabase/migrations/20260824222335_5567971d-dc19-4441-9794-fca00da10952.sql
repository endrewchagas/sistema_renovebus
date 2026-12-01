-- 1) Vínculo do preço com a versão de orçamento e invalidação de aprovações
ALTER TABLE public.veiculos
  ADD COLUMN IF NOT EXISTS preco_orcamento_id uuid REFERENCES public.orcamentos(id);

ALTER TABLE public.aprovacoes
  ADD COLUMN IF NOT EXISTS orcamento_id uuid REFERENCES public.orcamentos(id),
  ADD COLUMN IF NOT EXISTS invalidada_em timestamptz,
  ADD COLUMN IF NOT EXISTS invalidada_motivo text;

-- Retroativo: preços já formados valem sobre a versão vigente atual
UPDATE public.veiculos v
   SET preco_orcamento_id = o.id
  FROM public.orcamentos o
 WHERE o.veiculo_id = v.id
   AND o.situacao_versao = 'VIGENTE'
   AND o.status = 'CONCLUIDO'
   AND v.preco_orcamento_id IS NULL
   AND COALESCE(v.valor_de_venda, 0) > 0;

-- 2) preco_aprovado: uma aprovação sobre versão SUPERADA não satisfaz mais o gate
CREATE OR REPLACE FUNCTION public.preco_aprovado(_veiculo uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.veiculos v
                  WHERE v.id = _veiculo AND COALESCE(v.valor_de_venda,0) > 0)
     AND NOT EXISTS (SELECT 1 FROM public.aprovacoes a
                      WHERE a.veiculo_id = _veiculo
                        AND a.decisao = 'PENDENTE'
                        AND a.invalidada_em IS NULL)
     -- o preço precisa ter sido formado sobre a versão de orçamento vigente
     AND NOT EXISTS (
           SELECT 1
             FROM public.orcamentos o
             JOIN public.veiculos v2 ON v2.id = _veiculo
            WHERE o.veiculo_id = _veiculo
              AND o.situacao_versao = 'VIGENTE'
              AND o.status = 'CONCLUIDO'
              AND (v2.preco_orcamento_id IS NULL OR v2.preco_orcamento_id <> o.id)
         )
$function$;

-- 3) propor_valor_venda passa a carimbar a versão de orçamento usada
CREATE OR REPLACE FUNCTION public.propor_valor_venda(p_veiculo uuid, p_valor numeric, p_cliente text DEFAULT NULL::text, p_justificativa text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_ata numeric; v_custo numeric; v_sug numeric;
  v_desc numeric; v_margem numeric; v_margem_pct numeric;
  v_limite numeric; v_nivel aprovacao_nivel; v_ap uuid;
  v_pendente uuid; v_status veiculo_status; v_orc uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode propor valor de venda.';
  END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN RAISE EXCEPTION 'Informe um valor proposto válido.'; END IF;

  SELECT COALESCE(preco_ata,0), COALESCE(custo_preparacao_orcado,0), status_veiculo
    INTO v_ata, v_custo, v_status
    FROM public.veiculos WHERE id = p_veiculo FOR UPDATE;
  IF v_status IS NULL THEN RAISE EXCEPTION 'Veículo não encontrado.'; END IF;

  IF NOT public.tem_orcamento_concluido(p_veiculo) THEN
    RAISE EXCEPTION 'Não é possível propor o valor de venda sem orçamento concluído pela Manutenção. O preço sugerido depende do custo de preparação orçado.';
  END IF;

  SELECT id INTO v_orc FROM public.orcamentos
   WHERE veiculo_id = p_veiculo AND situacao_versao = 'VIGENTE' AND status = 'CONCLUIDO'
   ORDER BY versao DESC LIMIT 1;

  SELECT id INTO v_pendente FROM public.aprovacoes
   WHERE veiculo_id = p_veiculo AND decisao = 'PENDENTE' AND invalidada_em IS NULL LIMIT 1;
  IF v_pendente IS NOT NULL THEN
    RAISE EXCEPTION 'Já existe uma solicitação de aprovação pendente para este veículo.';
  END IF;

  v_sug := v_ata + v_custo;
  v_desc := CASE WHEN v_sug > 0 THEN ROUND(((v_sug - p_valor) / v_sug) * 100, 2) ELSE 0 END;
  v_margem := p_valor - v_sug;
  v_margem_pct := CASE WHEN p_valor > 0 THEN ROUND((v_margem / p_valor) * 100, 2) ELSE 0 END;

  SELECT desconto_maximo_percentual INTO v_limite FROM public.config_alcadas
   WHERE nivel = CASE WHEN v_perfil = 'comercial' THEN 'COMERCIAL'
                      WHEN v_perfil = 'gerente_comercial' THEN 'GERENTE_COMERCIAL'
                      ELSE 'DIRETORIA' END;
  v_limite := COALESCE(v_limite, 0);

  IF v_desc <= v_limite THEN
    UPDATE public.veiculos
       SET valor_de_venda = p_valor,
           desconto_pct = v_desc,
           preco_sugerido_venda = v_sug,
           preco_orcamento_id = v_orc,
           status_veiculo = 'EM_NEGOCIACAO',
           updated_at = now()
     WHERE id = p_veiculo;

    INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
    VALUES ('veiculo', p_veiculo, v_uid, 'proposta', 'valor_de_venda', NULL, p_valor::text),
           ('veiculo', p_veiculo, v_uid, 'status', 'status_veiculo', v_status::text, 'EM_NEGOCIACAO');

    RETURN jsonb_build_object('aprovacao_necessaria', false, 'desconto', v_desc, 'limite', v_limite);
  END IF;

  IF p_justificativa IS NULL OR btrim(p_justificativa) = '' THEN
    RAISE EXCEPTION 'Justificativa é obrigatória para solicitar aprovação.';
  END IF;

  SELECT CASE WHEN v_desc <= COALESCE((SELECT desconto_maximo_percentual FROM public.config_alcadas WHERE nivel='GERENTE_COMERCIAL'),12)
              THEN 'GERENTE'::aprovacao_nivel ELSE 'DIRETORIA'::aprovacao_nivel END INTO v_nivel;

  INSERT INTO public.aprovacoes (
    veiculo_id, nivel, decisao, justificativa, solicitante_id, cliente_nome,
    preco_ata, custo_preparacao, preco_sugerido, valor_proposto,
    desconto_percentual, margem_valor, margem_percentual, orcamento_id)
  VALUES (p_veiculo, v_nivel, 'PENDENTE', p_justificativa, v_uid, p_cliente,
    v_ata, v_custo, v_sug, p_valor, v_desc, v_margem, v_margem_pct, v_orc)
  RETURNING id INTO v_ap;

  UPDATE public.veiculos
     SET valor_de_venda = p_valor, desconto_pct = v_desc, preco_sugerido_venda = v_sug,
         preco_orcamento_id = v_orc,
         status_veiculo = 'AGUARDANDO_APROVACAO', updated_at = now()
   WHERE id = p_veiculo;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
  VALUES ('veiculo', p_veiculo, v_uid, 'solicitacao_aprovacao', 'desconto_pct', NULL, v_desc::text),
         ('veiculo', p_veiculo, v_uid, 'status', 'status_veiculo', v_status::text, 'AGUARDANDO_APROVACAO');

  RETURN jsonb_build_object('aprovacao_necessaria', true, 'aprovacao_id', v_ap,
                            'nivel', v_nivel::text, 'desconto', v_desc, 'limite', v_limite);
END $function$;

-- 4) Conclusão da revisão de orçamento
CREATE OR REPLACE FUNCTION public.concluir_revisao_orcamento(p_chamado uuid, p_comentario text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_novo uuid; v_ant uuid; v_veiculo uuid;
  v_versao int; v_versao_ant int;
  v_status text;
  v_com numeric; v_man numeric; v_total numeric; v_total_ant numeric;
  v_dif numeric; v_dif_pct numeric;
  v_incluidos int; v_removidos int; v_alterados int;
  v_prefixo text; v_placa text; v_ident text;
  v_oport uuid; v_status_veic veiculo_status;
  v_invalidou boolean := false;
  v_texto text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  IF NOT public.tem_perfil(ARRAY['manutencao','administrador']::app_perfil[]) THEN
    RAISE EXCEPTION 'Apenas a Manutenção pode concluir a revisão do orçamento.';
  END IF;

  SELECT id, veiculo_id, versao, status, orcamento_anterior_id
    INTO v_novo, v_veiculo, v_versao, v_status, v_ant
    FROM public.orcamentos
   WHERE chamado_id = p_chamado
   ORDER BY versao DESC LIMIT 1
   FOR UPDATE;
  IF v_novo IS NULL THEN RAISE EXCEPTION 'Nenhuma versão de orçamento vinculada a este chamado.'; END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Esta revisão já foi concluída.'; END IF;

  SELECT COUNT(*) FILTER (WHERE valor > 0) INTO v_incluidos
    FROM public.orcamento_itens WHERE orcamento_id = v_novo;
  IF v_incluidos = 0 THEN RAISE EXCEPTION 'Inclua ao menos um serviço com valor no orçamento.'; END IF;

  SELECT COALESCE(SUM(valor) FILTER (WHERE classificacao_custo = 'CUSTO_COMERCIAL'), 0),
         COALESCE(SUM(valor) FILTER (WHERE classificacao_custo = 'CUSTO_MANUTENCAO'), 0)
    INTO v_com, v_man
    FROM public.orcamento_itens WHERE orcamento_id = v_novo;
  v_total := v_com + v_man;

  SELECT versao, COALESCE(valor_total, 0) INTO v_versao_ant, v_total_ant
    FROM public.orcamentos WHERE id = v_ant FOR UPDATE;
  v_total_ant := COALESCE(v_total_ant, 0);
  v_dif := v_total - v_total_ant;
  v_dif_pct := CASE WHEN v_total_ant > 0 THEN ROUND((v_dif / v_total_ant) * 100, 2) ELSE 0 END;

  -- comparativo de itens (chave: tipo de serviço)
  SELECT
    COUNT(*) FILTER (WHERE a.tipo_servico IS NULL),
    COUNT(*) FILTER (WHERE n.tipo_servico IS NULL),
    COUNT(*) FILTER (WHERE a.tipo_servico IS NOT NULL AND n.tipo_servico IS NOT NULL AND a.valor <> n.valor)
  INTO v_incluidos, v_removidos, v_alterados
  FROM (SELECT tipo_servico, SUM(valor) AS valor FROM public.orcamento_itens WHERE orcamento_id = v_novo GROUP BY 1) n
  FULL JOIN (SELECT tipo_servico, SUM(valor) AS valor FROM public.orcamento_itens WHERE orcamento_id = v_ant GROUP BY 1) a
    ON a.tipo_servico = n.tipo_servico;

  -- troca de vigência em uma única transação, respeitando o índice único
  UPDATE public.orcamentos
     SET situacao_versao = 'SUPERADA', updated_at = now()
   WHERE veiculo_id = v_veiculo AND id <> v_novo AND situacao_versao = 'VIGENTE';

  UPDATE public.orcamentos
     SET status = 'CONCLUIDO',
         situacao_versao = 'VIGENTE',
         subtotal_custo_comercial = v_com,
         subtotal_custo_manutencao = v_man,
         valor_total = v_total,
         concluido_por = v_uid,
         concluido_em = now(),
         updated_at = now()
   WHERE id = v_novo;

  SELECT prefixo_frota, placa, status_veiculo INTO v_prefixo, v_placa, v_status_veic
    FROM public.veiculos WHERE id = v_veiculo FOR UPDATE;
  v_ident := COALESCE(v_prefixo, v_placa, '—');

  UPDATE public.veiculos
     SET custo_comercial_orcado = v_com,
         custo_manutencao_orcado = v_man,
         custo_preparacao_orcado = v_total,
         updated_at = now()
   WHERE id = v_veiculo;

  UPDATE public.chamados SET status = 'CONCLUIDO', concluido_em = now() WHERE id = p_chamado;

  -- invalidação da aprovação de desconto formada sobre a versão superada
  UPDATE public.aprovacoes
     SET invalidada_em = now(),
         invalidada_motivo = 'Custo revisado: orçamento v' || v_versao_ant::text || ' → v' || v_versao::text
   WHERE veiculo_id = v_veiculo
     AND invalidada_em IS NULL
     AND (orcamento_id IS NULL OR orcamento_id <> v_novo)
     AND decisao IN ('PENDENTE','APROVADO');
  GET DIAGNOSTICS v_incluidos = ROW_COUNT;
  v_invalidou := v_incluidos > 0;

  -- o preço deixa de valer: precisa de nova submissão à alçada
  UPDATE public.veiculos
     SET preco_orcamento_id = NULL,
         status_veiculo = CASE
           WHEN status_veiculo IN ('EM_NEGOCIACAO','AGUARDANDO_APROVACAO')
           THEN 'ORCAMENTO_CONCLUIDO'::veiculo_status ELSE status_veiculo END,
         updated_at = now()
   WHERE id = v_veiculo
     AND COALESCE(valor_de_venda, 0) > 0;

  v_oport := public.oportunidade_do_veiculo(v_veiculo);
  IF v_oport IS NOT NULL THEN
    UPDATE public.oportunidades
       SET status_oportunidade = 'ABERTA'::oportunidade_status
     WHERE id = v_oport
       AND status_oportunidade IN ('EM_APROVACAO','VENDA_CONFIRMADA','ABERTA');
  END IF;

  v_texto :=
    'Revisão de orçamento concluída (v' || v_versao_ant::text || ' → v' || v_versao::text || '). '
    || 'Itens incluídos: ' || (SELECT COUNT(*) FROM (
         SELECT tipo_servico FROM public.orcamento_itens WHERE orcamento_id = v_novo
         EXCEPT SELECT tipo_servico FROM public.orcamento_itens WHERE orcamento_id = v_ant) x)::text
    || ' · removidos: ' || v_removidos::text
    || ' · alterados: ' || v_alterados::text || '. '
    || 'Total anterior: R$ ' || to_char(v_total_ant, 'FM999G999G990D00')
    || ' · Total novo: R$ ' || to_char(v_total, 'FM999G999G990D00')
    || ' · Diferença: R$ ' || to_char(v_dif, 'FM999G999G990D00')
    || ' (' || to_char(v_dif_pct, 'FM990D00') || '%).'
    || CASE WHEN v_invalidou
            THEN ' A aprovação de preço anterior foi invalidada: o veículo volta à negociação e o desconto precisa de nova submissão à alçada.'
            ELSE '' END
    || CASE WHEN p_comentario IS NOT NULL AND btrim(p_comentario) <> ''
            THEN ' Observação: ' || btrim(p_comentario) ELSE '' END;

  INSERT INTO public.comentarios (chamado_id, autor_id, texto) VALUES (p_chamado, v_uid, v_texto);

  PERFORM public.auditar('orcamento', v_novo, 'conclusao_revisao', 'valor_total',
                         v_total_ant::text, v_total::text);
  PERFORM public.auditar('veiculo', v_veiculo, 'conclusao_revisao_orcamento', 'orcamento',
                         'v' || v_versao_ant::text || ' — R$ ' || to_char(v_total_ant, 'FM999G999G990D00'),
                         'v' || v_versao::text || ' — R$ ' || to_char(v_total, 'FM999G999G990D00')
                         || ' (dif. R$ ' || to_char(v_dif, 'FM999G999G990D00') || ' / ' || to_char(v_dif_pct, 'FM990D00') || '%)');
  IF v_invalidou THEN
    PERFORM public.auditar('veiculo', v_veiculo, 'invalidacao_aprovacao', 'preco_aprovado', 'true', 'false');
  END IF;

  PERFORM public.notificar_perfis(
    ARRAY['comercial','gerente_comercial']::app_perfil[],
    'orcamento_revisao_concluida',
    'Custo revisado — veículo ' || v_ident,
    v_texto,
    'veiculo', v_veiculo, '/analise-preco/' || v_veiculo::text, v_uid);
END $function$;

REVOKE ALL ON FUNCTION public.concluir_revisao_orcamento(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.concluir_revisao_orcamento(uuid, text) TO authenticated;