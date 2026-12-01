-- ============ colunas ============
ALTER TABLE public.recebimentos
  ADD COLUMN IF NOT EXISTS oportunidade_id uuid REFERENCES public.oportunidades(id),
  ADD COLUMN IF NOT EXISTS forma_recebimento text;

ALTER TABLE public.oportunidades
  ADD COLUMN IF NOT EXISTS valor_total_proposto numeric;

ALTER TABLE public.chamados
  ADD COLUMN IF NOT EXISTS escopo public.chamado_escopo NOT NULL DEFAULT 'VEICULO';

CREATE INDEX IF NOT EXISTS idx_recebimentos_oportunidade ON public.recebimentos(oportunidade_id);

-- ============ tabelas da preparacao ============
CREATE TABLE IF NOT EXISTS public.chamado_preparacao_info (
  chamado_id uuid PRIMARY KEY REFERENCES public.chamados(id) ON DELETE CASCADE,
  data_inicio date,
  data_prevista_entrega date,
  data_conclusao_real date,
  oficina text,
  observacoes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.prep_data_prevista_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chamado_id uuid NOT NULL REFERENCES public.chamados(id) ON DELETE CASCADE,
  data_anterior date,
  data_nova date NOT NULL,
  motivo text NOT NULL,
  autor_id uuid REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.chamado_preparacao_info TO authenticated;
GRANT ALL ON public.chamado_preparacao_info TO service_role;
GRANT SELECT, INSERT ON public.prep_data_prevista_historico TO authenticated;
GRANT ALL ON public.prep_data_prevista_historico TO service_role;

ALTER TABLE public.chamado_preparacao_info ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prep_data_prevista_historico ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS prep_info_select ON public.chamado_preparacao_info;
CREATE POLICY prep_info_select ON public.chamado_preparacao_info
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
DROP POLICY IF EXISTS prep_info_write ON public.chamado_preparacao_info;
CREATE POLICY prep_info_write ON public.chamado_preparacao_info
  FOR ALL TO authenticated
  USING (public.pode_editar_area('manutencao'::app_area))
  WITH CHECK (public.pode_editar_area('manutencao'::app_area));

DROP POLICY IF EXISTS prep_hist_select ON public.prep_data_prevista_historico;
CREATE POLICY prep_hist_select ON public.prep_data_prevista_historico
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
DROP POLICY IF EXISTS prep_hist_insert ON public.prep_data_prevista_historico;
CREATE POLICY prep_hist_insert ON public.prep_data_prevista_historico
  FOR INSERT TO authenticated
  WITH CHECK (public.pode_editar_area('manutencao'::app_area));

DROP TRIGGER IF EXISTS trg_prep_info_updated_at ON public.chamado_preparacao_info;
CREATE TRIGGER trg_prep_info_updated_at BEFORE UPDATE ON public.chamado_preparacao_info
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- ============ helpers de oportunidade ============
CREATE OR REPLACE FUNCTION public.oportunidade_do_veiculo(_veiculo uuid)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT ov.oportunidade_id FROM public.oportunidade_veiculos ov
   WHERE ov.veiculo_id = _veiculo
   ORDER BY ov.id LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.valor_total_oportunidade(_oportunidade uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(o.valor_total_proposto, o.valor_proposto,
           (SELECT SUM(COALESCE(ov.valor_individual,0)) FROM public.oportunidade_veiculos ov
             WHERE ov.oportunidade_id = o.id), 0)
    FROM public.oportunidades o WHERE o.id = _oportunidade
$$;

CREATE OR REPLACE FUNCTION public.total_recebido_oportunidade(_oportunidade uuid, _veiculo uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(SUM(r.valor),0) FROM public.recebimentos r
   WHERE (_oportunidade IS NOT NULL AND (r.oportunidade_id = _oportunidade
          OR r.veiculo_id IN (SELECT veiculo_id FROM public.oportunidade_veiculos WHERE oportunidade_id = _oportunidade)))
      OR (_oportunidade IS NULL AND r.veiculo_id = _veiculo)
$$;

CREATE OR REPLACE FUNCTION public.tem_quitacao(_oportunidade uuid, _veiculo uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.recebimentos r
     WHERE r.tipo = 'QUITACAO'
       AND ((_oportunidade IS NOT NULL AND (r.oportunidade_id = _oportunidade
              OR r.veiculo_id IN (SELECT veiculo_id FROM public.oportunidade_veiculos WHERE oportunidade_id = _oportunidade)))
        OR (_oportunidade IS NULL AND r.veiculo_id = _veiculo)))
$$;

-- ============ confirmar_recebimento ============
CREATE OR REPLACE FUNCTION public.confirmar_recebimento(p_chamado uuid, p_tipo text, p_valor numeric, p_data date, p_comprovante text DEFAULT NULL::text, p_forma text DEFAULT NULL::text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_veiculo uuid; v_tipo chamado_tipo; v_oport uuid;
  v_id uuid; v_alvo numeric; v_recebido numeric; v_tem_sinal int; v_v uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('financeiro','administrador') THEN
    RAISE EXCEPTION 'Apenas o Financeiro pode confirmar recebimentos.';
  END IF;
  IF p_tipo NOT IN ('SINAL','QUITACAO') THEN RAISE EXCEPTION 'Tipo de recebimento inválido.'; END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN RAISE EXCEPTION 'Informe um valor válido.'; END IF;

  SELECT c.veiculo_id, c.tipo, c.oportunidade_id INTO v_veiculo, v_tipo, v_oport
    FROM public.chamados c WHERE c.id = p_chamado;
  IF v_tipo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_tipo <> 'FINANCEIRO' THEN RAISE EXCEPTION 'Chamado não é do tipo Financeiro.'; END IF;

  v_oport := COALESCE(v_oport, public.oportunidade_do_veiculo(v_veiculo));

  IF v_oport IS NOT NULL THEN
    v_alvo := public.valor_total_oportunidade(v_oport);
  ELSE
    SELECT COALESCE(valor_de_venda,0) INTO v_alvo FROM public.veiculos WHERE id = v_veiculo;
  END IF;

  IF public.tem_quitacao(v_oport, v_veiculo) THEN
    RAISE EXCEPTION 'Já existe uma quitação registrada para esta oportunidade.';
  END IF;

  IF p_tipo = 'QUITACAO' THEN
    IF p_comprovante IS NULL OR btrim(p_comprovante) = '' THEN
      RAISE EXCEPTION 'O comprovante é obrigatório para registrar a quitação.';
    END IF;
    SELECT COUNT(*) INTO v_tem_sinal FROM public.recebimentos r
     WHERE r.tipo = 'SINAL'
       AND ((v_oport IS NOT NULL AND (r.oportunidade_id = v_oport
             OR r.veiculo_id IN (SELECT veiculo_id FROM public.oportunidade_veiculos WHERE oportunidade_id = v_oport)))
        OR (v_oport IS NULL AND r.veiculo_id = v_veiculo));
    IF v_tem_sinal = 0 AND (v_alvo <= 0 OR p_valor < v_alvo) THEN
      RAISE EXCEPTION 'Registre o sinal antes da quitação, ou informe o valor total da venda (pagamento à vista).';
    END IF;
  END IF;

  INSERT INTO public.recebimentos (chamado_id, veiculo_id, oportunidade_id, tipo, valor, data_recebimento,
                                   comprovante_url, forma_recebimento, observacao, registrado_por)
  VALUES (p_chamado, v_veiculo, v_oport, p_tipo::recebimento_tipo, p_valor, COALESCE(p_data, current_date),
          p_comprovante, NULLIF(btrim(COALESCE(p_forma,'')),''), NULLIF(btrim(COALESCE(p_forma,'')),''), v_uid)
  RETURNING id INTO v_id;

  UPDATE public.chamados
     SET status = CASE WHEN status = 'ABERTO' THEN 'EM_ANDAMENTO'::chamado_status ELSE status END,
         responsavel_id = COALESCE(responsavel_id, v_uid)
   WHERE id = p_chamado;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', p_chamado, v_uid, 'recebimento', p_tipo, p_valor::text);

  IF v_oport IS NOT NULL THEN
    FOR v_v IN SELECT veiculo_id FROM public.oportunidade_veiculos WHERE oportunidade_id = v_oport LOOP
      PERFORM public.avaliar_gate_liberacao(v_v);
    END LOOP;
  END IF;
  PERFORM public.avaliar_gate_liberacao(v_veiculo);

  RETURN v_id;
END $function$;

-- ============ definir_data_prevista_entrega ============
CREATE OR REPLACE FUNCTION public.definir_data_prevista_entrega(p_chamado uuid, p_data date, p_motivo text DEFAULT NULL::text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_tipo chamado_tipo; v_veiculo uuid; v_codigo text; v_atual date; v_veic text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('manutencao','administrador') THEN
    RAISE EXCEPTION 'Apenas a Manutenção pode definir a data prevista de entrega.';
  END IF;
  IF p_data IS NULL THEN RAISE EXCEPTION 'Informe a data prevista de entrega.'; END IF;

  SELECT tipo, veiculo_id, codigo INTO v_tipo, v_veiculo, v_codigo FROM public.chamados WHERE id = p_chamado;
  IF v_tipo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_tipo <> 'PREPARACAO' THEN RAISE EXCEPTION 'Chamado não é do tipo Preparação.'; END IF;

  SELECT data_prevista_entrega INTO v_atual FROM public.chamado_preparacao_info WHERE chamado_id = p_chamado;

  IF v_atual IS NOT NULL AND v_atual <> p_data AND (p_motivo IS NULL OR btrim(p_motivo) = '') THEN
    RAISE EXCEPTION 'Informe o motivo da alteração da data prevista de entrega.';
  END IF;

  INSERT INTO public.chamado_preparacao_info (chamado_id, data_prevista_entrega)
  VALUES (p_chamado, p_data)
  ON CONFLICT (chamado_id) DO UPDATE SET data_prevista_entrega = EXCLUDED.data_prevista_entrega, updated_at = now();

  IF v_atual IS DISTINCT FROM p_data THEN
    SELECT COALESCE(v.prefixo_frota, v.prefixo, v.placa, 'veículo') INTO v_veic
      FROM public.veiculos v WHERE v.id = v_veiculo;

    IF v_atual IS NOT NULL THEN
      INSERT INTO public.prep_data_prevista_historico (chamado_id, data_anterior, data_nova, motivo, autor_id)
      VALUES (p_chamado, v_atual, p_data, btrim(p_motivo), v_uid);
    END IF;

    PERFORM public.auditar('chamado', p_chamado, 'data_prevista_entrega', 'data_prevista_entrega',
                           v_atual::text, p_data::text);

    PERFORM public.notificar_perfis(
      ARRAY['comercial','gerente_comercial']::app_perfil[], 'PREPARACAO_DATA',
      CASE WHEN v_atual IS NULL THEN 'Data prevista de entrega definida' ELSE 'Data prevista de entrega alterada' END,
      'Veículo ' || COALESCE(v_veic,'—') || ' · ' ||
        CASE WHEN v_atual IS NULL THEN 'prevista para ' || to_char(p_data,'DD/MM/YYYY')
             ELSE 'de ' || to_char(v_atual,'DD/MM/YYYY') || ' para ' || to_char(p_data,'DD/MM/YYYY') END ||
        COALESCE(' · Motivo: ' || NULLIF(btrim(COALESCE(p_motivo,'')),''), ''),
      'chamado', p_chamado, '/chamados/' || p_chamado::text, v_uid);
  END IF;
END $function$;

-- ============ concluir_chamado_area ============
CREATE OR REPLACE FUNCTION public.concluir_chamado_area(p_chamado uuid, p_comentario text DEFAULT NULL::text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_tipo chamado_tipo; v_status chamado_status; v_veiculo uuid; v_oport uuid;
  v_n int; v_pend int; v_bloq boolean; v_total numeric; v_alvo numeric; v_recebido numeric;
  v_prev date; v_sem_foto int;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  SELECT tipo, status, veiculo_id, oportunidade_id INTO v_tipo, v_status, v_veiculo, v_oport
    FROM public.chamados WHERE id = p_chamado FOR UPDATE;
  IF v_tipo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Chamado já concluído.'; END IF;
  v_oport := COALESCE(v_oport, public.oportunidade_do_veiculo(v_veiculo));

  IF v_perfil <> 'administrador' THEN
    IF v_tipo = 'DOCUMENTACAO' AND v_perfil <> 'documentacao' THEN RAISE EXCEPTION 'Apenas a Documentação pode concluir este chamado.'; END IF;
    IF v_tipo = 'MULTAS_DEBITOS' AND v_perfil <> 'multas_debitos' THEN RAISE EXCEPTION 'Apenas Multas e Débitos pode concluir este chamado.'; END IF;
    IF v_tipo = 'FINANCEIRO' AND v_perfil <> 'financeiro' THEN RAISE EXCEPTION 'Apenas o Financeiro pode concluir este chamado.'; END IF;
    IF v_tipo = 'PREPARACAO' AND v_perfil <> 'manutencao' THEN RAISE EXCEPTION 'Apenas a Manutenção pode concluir este chamado.'; END IF;
  END IF;

  IF v_tipo = 'DOCUMENTACAO' THEN
    SELECT COUNT(*) INTO v_n FROM public.documentacao_itens WHERE chamado_id = p_chamado;
    IF v_n = 0 THEN RAISE EXCEPTION 'Inclua ao menos um item no checklist de baixas.'; END IF;
    SELECT COUNT(*) INTO v_pend FROM public.documentacao_itens WHERE chamado_id = p_chamado AND status <> 'CONCLUIDO';
    IF v_pend > 0 THEN RAISE EXCEPTION 'Existem % item(ns) do checklist não concluídos.', v_pend; END IF;

  ELSIF v_tipo = 'MULTAS_DEBITOS' THEN
    SELECT COALESCE(bloqueio_impeditivo,false) INTO v_bloq FROM public.chamado_multas_info WHERE chamado_id = p_chamado;
    IF COALESCE(v_bloq,false) THEN RAISE EXCEPTION 'Existe bloqueio impeditivo de transferência. Regularize antes de concluir.'; END IF;
    SELECT COUNT(*) INTO v_pend FROM public.debitos_itens WHERE chamado_id = p_chamado AND status <> 'CONCLUIDO';
    IF v_pend > 0 THEN RAISE EXCEPTION 'Existem % pendência(s) de débito não concluída(s).', v_pend; END IF;

  ELSIF v_tipo = 'FINANCEIRO' THEN
    IF v_oport IS NOT NULL THEN
      v_alvo := public.valor_total_oportunidade(v_oport);
    ELSE
      SELECT COALESCE(valor_de_venda,0) INTO v_alvo FROM public.veiculos WHERE id = v_veiculo;
    END IF;
    v_recebido := public.total_recebido_oportunidade(v_oport, v_veiculo);
    IF NOT public.tem_quitacao(v_oport, v_veiculo) OR v_recebido < v_alvo THEN
      RAISE EXCEPTION 'Registre a quitação integral antes de concluir o chamado financeiro.';
    END IF;

  ELSIF v_tipo = 'PREPARACAO' THEN
    SELECT data_prevista_entrega INTO v_prev FROM public.chamado_preparacao_info WHERE chamado_id = p_chamado;
    IF v_prev IS NULL THEN
      RAISE EXCEPTION 'Informe a data prevista de entrega antes de concluir a preparação.';
    END IF;
    SELECT COUNT(*) INTO v_pend FROM public.preparacao_itens
      WHERE chamado_id = p_chamado AND (executado = false OR custo_realizado IS NULL);
    IF v_pend > 0 THEN RAISE EXCEPTION 'Existem % item(ns) sem execução ou sem custo realizado.', v_pend; END IF;
    SELECT COUNT(*) INTO v_sem_foto FROM public.preparacao_itens pi
     WHERE pi.chamado_id = p_chamado AND pi.executado = true
       AND NOT EXISTS (SELECT 1 FROM public.anexos a
                        WHERE a.entidade_tipo = 'preparacao_item' AND a.entidade_id = pi.id AND a.tipo = 'FOTO');
    IF v_sem_foto > 0 THEN
      RAISE EXCEPTION 'Existem % item(ns) executados sem evidência fotográfica.', v_sem_foto;
    END IF;
    SELECT COALESCE(SUM(custo_realizado),0) INTO v_total FROM public.preparacao_itens WHERE chamado_id = p_chamado;
    UPDATE public.veiculos SET custo_preparacao_realizado = v_total, updated_at = now() WHERE id = v_veiculo;
    UPDATE public.chamado_preparacao_info SET data_conclusao_real = current_date, updated_at = now()
      WHERE chamado_id = p_chamado;
  END IF;

  UPDATE public.chamados SET status = 'CONCLUIDO', concluido_em = now(),
         responsavel_id = COALESCE(responsavel_id, v_uid)
   WHERE id = p_chamado;

  IF v_tipo = 'FINANCEIRO' AND v_oport IS NOT NULL THEN
    UPDATE public.oportunidades SET status_oportunidade = 'EM_EXECUCAO'
     WHERE id = v_oport AND status_oportunidade <> 'EM_EXECUCAO';
  END IF;

  IF p_comentario IS NOT NULL AND btrim(p_comentario) <> '' THEN
    INSERT INTO public.comentarios (chamado_id, autor_id, texto) VALUES (p_chamado, v_uid, p_comentario);
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', p_chamado, v_uid, 'conclusao', 'status', 'CONCLUIDO');

  PERFORM public.avaliar_gate_liberacao(v_veiculo);
END $function$;

-- ============ abrir_chamado_area ============
CREATE OR REPLACE FUNCTION public.abrir_chamado_area(p_veiculo uuid, p_tipo text, p_observacoes text DEFAULT NULL::text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil; v_tipo chamado_tipo; v_codigo text; v_horas int;
  v_chamado uuid; v_existente uuid; v_orcamento uuid; v_oport uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode acionar as áreas.';
  END IF;
  IF p_tipo NOT IN ('DOCUMENTACAO','MULTAS_DEBITOS','FINANCEIRO','PREPARACAO') THEN
    RAISE EXCEPTION 'Tipo de acionamento inválido.';
  END IF;
  v_tipo := p_tipo::chamado_tipo;
  v_oport := public.oportunidade_do_veiculo(p_veiculo);

  SELECT id INTO v_existente FROM public.chamados
   WHERE veiculo_id = p_veiculo AND tipo = v_tipo
     AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO') LIMIT 1;
  IF v_existente IS NOT NULL THEN RETURN v_existente; END IF;

  IF v_tipo = 'PREPARACAO' AND NOT public.tem_quitacao(v_oport, p_veiculo) THEN
    RAISE EXCEPTION 'Aguardando confirmação da quitação pelo Financeiro.';
  END IF;

  SELECT prazo_horas INTO v_horas FROM public.config_sla WHERE tipo_chamado = v_tipo;
  v_codigo := public.proximo_codigo('CH');

  INSERT INTO public.chamados (codigo, veiculo_id, oportunidade_id, escopo, tipo, solicitante_id, status, aberto_em, prazo_sla, observacoes)
  VALUES (v_codigo, p_veiculo, v_oport,
          CASE WHEN v_tipo = 'FINANCEIRO' THEN 'OPORTUNIDADE'::chamado_escopo ELSE 'VEICULO'::chamado_escopo END,
          v_tipo, v_uid, 'ABERTO', now(),
          CASE WHEN v_horas IS NOT NULL THEN now() + make_interval(hours => v_horas) END, p_observacoes)
  RETURNING id INTO v_chamado;

  IF v_tipo = 'MULTAS_DEBITOS' THEN
    INSERT INTO public.chamado_multas_info (chamado_id) VALUES (v_chamado) ON CONFLICT DO NOTHING;
  END IF;

  IF v_tipo = 'PREPARACAO' THEN
    INSERT INTO public.chamado_preparacao_info (chamado_id, data_inicio)
    VALUES (v_chamado, current_date) ON CONFLICT DO NOTHING;

    SELECT id INTO v_orcamento FROM public.orcamentos
      WHERE veiculo_id = p_veiculo AND status = 'CONCLUIDO'
      ORDER BY updated_at DESC LIMIT 1;
    IF v_orcamento IS NOT NULL THEN
      INSERT INTO public.preparacao_itens (chamado_id, titulo, servico, custo_estimado, ordem)
      SELECT v_chamado, oi.tipo_servico, oi.tipo_servico, COALESCE(oi.valor, 0),
             ROW_NUMBER() OVER (ORDER BY oi.created_at)
        FROM public.orcamento_itens oi
       WHERE oi.orcamento_id = v_orcamento AND oi.classificacao_custo = 'CUSTO_MANUTENCAO';
    END IF;
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', v_chamado, v_uid, 'criacao', 'tipo', p_tipo);

  RETURN v_chamado;
END $function$;

REVOKE ALL ON FUNCTION public.definir_data_prevista_entrega(uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.definir_data_prevista_entrega(uuid, date, text) TO authenticated;
REVOKE ALL ON FUNCTION public.oportunidade_do_veiculo(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.valor_total_oportunidade(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.total_recebido_oportunidade(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.tem_quitacao(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.oportunidade_do_veiculo(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.valor_total_oportunidade(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.total_recebido_oportunidade(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tem_quitacao(uuid, uuid) TO authenticated;