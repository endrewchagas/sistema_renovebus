CREATE TABLE IF NOT EXISTS public.chamado_contrato_info (
  chamado_id uuid PRIMARY KEY REFERENCES public.chamados(id) ON DELETE CASCADE,
  oportunidade_id uuid NOT NULL REFERENCES public.oportunidades(id),
  quantidade_veiculos int NOT NULL DEFAULT 1,
  valor_total numeric,
  forma_pagamento text,
  prazo_entrega date,
  foro text,
  minuta_url text,
  contrato_assinado_url text,
  enviado_assinatura_em date,
  assinatura_vendedora_em date,
  assinatura_compradora_em date,
  observacoes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.contrato_docs_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chamado_id uuid NOT NULL REFERENCES public.chamados(id) ON DELETE CASCADE,
  documento text NOT NULL,
  aplicavel_a text NOT NULL DEFAULT 'AMBOS',
  status public.doc_item_status NOT NULL DEFAULT 'PENDENTE',
  arquivo_url text,
  observacao text,
  ordem int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS contrato_docs_itens_chamado_idx ON public.contrato_docs_itens (chamado_id);
CREATE INDEX IF NOT EXISTS chamado_contrato_info_oport_idx ON public.chamado_contrato_info (oportunidade_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.chamado_contrato_info TO authenticated;
GRANT ALL ON public.chamado_contrato_info TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contrato_docs_itens TO authenticated;
GRANT ALL ON public.contrato_docs_itens TO service_role;

ALTER TABLE public.chamado_contrato_info ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contrato_docs_itens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "contrato_info_read" ON public.chamado_contrato_info;
CREATE POLICY "contrato_info_read" ON public.chamado_contrato_info
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
DROP POLICY IF EXISTS "contrato_info_write" ON public.chamado_contrato_info;
CREATE POLICY "contrato_info_write" ON public.chamado_contrato_info
  FOR ALL TO authenticated
  USING (public.pode_editar_area('comercial'))
  WITH CHECK (public.pode_editar_area('comercial'));

DROP POLICY IF EXISTS "contrato_docs_read" ON public.contrato_docs_itens;
CREATE POLICY "contrato_docs_read" ON public.contrato_docs_itens
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
DROP POLICY IF EXISTS "contrato_docs_write" ON public.contrato_docs_itens;
CREATE POLICY "contrato_docs_write" ON public.contrato_docs_itens
  FOR ALL TO authenticated
  USING (public.pode_editar_area('comercial'))
  WITH CHECK (public.pode_editar_area('comercial'));

DROP TRIGGER IF EXISTS trg_contrato_info_touch ON public.chamado_contrato_info;
CREATE TRIGGER trg_contrato_info_touch BEFORE UPDATE ON public.chamado_contrato_info
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
DROP TRIGGER IF EXISTS trg_contrato_docs_touch ON public.contrato_docs_itens;
CREATE TRIGGER trg_contrato_docs_touch BEFORE UPDATE ON public.contrato_docs_itens
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

CREATE OR REPLACE FUNCTION public.chamado_tipo_perfis(_tipo chamado_tipo)
RETURNS app_perfil[]
LANGUAGE sql IMMUTABLE SET search_path = public
AS $function$
  SELECT CASE _tipo
    WHEN 'ORCAMENTO' THEN ARRAY['manutencao']::app_perfil[]
    WHEN 'PREPARACAO' THEN ARRAY['manutencao']::app_perfil[]
    WHEN 'DOCUMENTACAO' THEN ARRAY['documentacao']::app_perfil[]
    WHEN 'MULTAS_DEBITOS' THEN ARRAY['multas_debitos']::app_perfil[]
    WHEN 'FINANCEIRO' THEN ARRAY['financeiro']::app_perfil[]
    WHEN 'CONTRATO' THEN ARRAY['comercial','gerente_comercial']::app_perfil[]
    WHEN 'NOTA_FISCAL' THEN ARRAY['comercial','gerente_comercial']::app_perfil[]
    WHEN 'ENTREGA' THEN ARRAY['comercial','gerente_comercial']::app_perfil[]
  END
$function$;

CREATE OR REPLACE FUNCTION public.abrir_chamado_area(p_veiculo uuid, p_tipo text, p_observacoes text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil; v_tipo chamado_tipo; v_codigo text; v_horas int;
  v_chamado uuid; v_existente uuid; v_orcamento uuid; v_oport uuid;
  v_status_op oportunidade_status; v_tipo_cliente tipo_cliente;
  v_qtd int; v_valor numeric;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode acionar as áreas.';
  END IF;
  IF p_tipo NOT IN ('DOCUMENTACAO','MULTAS_DEBITOS','FINANCEIRO','PREPARACAO','CONTRATO') THEN
    RAISE EXCEPTION 'Tipo de acionamento inválido.';
  END IF;
  v_tipo := p_tipo::chamado_tipo;
  v_oport := public.oportunidade_do_veiculo(p_veiculo);

  IF v_tipo = 'CONTRATO' THEN
    IF v_oport IS NULL THEN
      RAISE EXCEPTION 'O veículo não está vinculado a nenhuma oportunidade.';
    END IF;
    SELECT status_oportunidade, tipo_cliente INTO v_status_op, v_tipo_cliente
      FROM public.oportunidades WHERE id = v_oport;
    IF v_status_op NOT IN ('VENDA_CONFIRMADA','EM_EXECUCAO') THEN
      RAISE EXCEPTION 'O contrato exige a venda confirmada da oportunidade.';
    END IF;
    SELECT id INTO v_existente FROM public.chamados
     WHERE oportunidade_id = v_oport AND tipo = 'CONTRATO'
       AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO') LIMIT 1;
    IF v_existente IS NOT NULL THEN RETURN v_existente; END IF;
  ELSE
    SELECT id INTO v_existente FROM public.chamados
     WHERE veiculo_id = p_veiculo AND tipo = v_tipo
       AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO') LIMIT 1;
    IF v_existente IS NOT NULL THEN RETURN v_existente; END IF;
  END IF;

  IF v_tipo = 'PREPARACAO' AND NOT public.tem_quitacao(v_oport, p_veiculo) THEN
    RAISE EXCEPTION 'Aguardando confirmação da quitação pelo Financeiro.';
  END IF;

  SELECT prazo_horas INTO v_horas FROM public.config_sla WHERE tipo_chamado = v_tipo;
  v_codigo := public.proximo_codigo('CH');

  INSERT INTO public.chamados (codigo, veiculo_id, oportunidade_id, escopo, tipo, solicitante_id, status, aberto_em, prazo_sla, observacoes)
  VALUES (v_codigo, p_veiculo, v_oport,
          CASE WHEN v_tipo IN ('FINANCEIRO','CONTRATO') THEN 'OPORTUNIDADE'::chamado_escopo ELSE 'VEICULO'::chamado_escopo END,
          v_tipo, v_uid, 'ABERTO', now(),
          CASE WHEN v_horas IS NOT NULL THEN now() + make_interval(hours => v_horas) END, p_observacoes)
  RETURNING id INTO v_chamado;

  IF v_tipo = 'MULTAS_DEBITOS' THEN
    INSERT INTO public.chamado_multas_info (chamado_id) VALUES (v_chamado) ON CONFLICT DO NOTHING;
  END IF;

  IF v_tipo = 'CONTRATO' THEN
    SELECT COUNT(*) INTO v_qtd FROM public.oportunidade_veiculos WHERE oportunidade_id = v_oport;
    v_valor := public.valor_total_oportunidade(v_oport);

    INSERT INTO public.chamado_contrato_info (chamado_id, oportunidade_id, quantidade_veiculos, valor_total)
    VALUES (v_chamado, v_oport, GREATEST(COALESCE(v_qtd,1),1), v_valor)
    ON CONFLICT DO NOTHING;

    IF v_tipo_cliente = 'PJ' THEN
      INSERT INTO public.contrato_docs_itens (chamado_id, documento, aplicavel_a, ordem)
      VALUES
        (v_chamado, 'Contrato social ou última alteração', 'PJ', 1),
        (v_chamado, 'Cartão CNPJ', 'PJ', 2),
        (v_chamado, 'RG e CPF do representante legal', 'PJ', 3),
        (v_chamado, 'Procuração (quando aplicável)', 'PJ', 4),
        (v_chamado, 'Comprovante de endereço', 'PJ', 5);
    ELSE
      INSERT INTO public.contrato_docs_itens (chamado_id, documento, aplicavel_a, ordem)
      VALUES
        (v_chamado, 'RG e CPF', 'PF', 1),
        (v_chamado, 'Comprovante de endereço', 'PF', 2),
        (v_chamado, 'Comprovante de estado civil', 'PF', 3);
    END IF;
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

CREATE OR REPLACE FUNCTION public.concluir_chamado_area(p_chamado uuid, p_comentario text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_tipo chamado_tipo; v_status chamado_status; v_veiculo uuid; v_oport uuid;
  v_n int; v_pend int; v_bloq boolean; v_total numeric; v_alvo numeric; v_recebido numeric;
  v_prev date; v_sem_foto int;
  v_info public.chamado_contrato_info%ROWTYPE;
  r record;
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
    IF v_tipo = 'CONTRATO' AND v_perfil NOT IN ('comercial','gerente_comercial') THEN RAISE EXCEPTION 'Apenas o Comercial pode concluir o contrato.'; END IF;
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

  ELSIF v_tipo = 'CONTRATO' THEN
    SELECT * INTO v_info FROM public.chamado_contrato_info WHERE chamado_id = p_chamado;
    IF v_info.chamado_id IS NULL THEN RAISE EXCEPTION 'Dados do contrato não encontrados.'; END IF;
    SELECT COUNT(*) INTO v_pend FROM public.contrato_docs_itens
      WHERE chamado_id = p_chamado AND aplicavel_a <> 'NAO_APLICAVEL' AND status <> 'CONCLUIDO';
    IF v_pend > 0 THEN
      RAISE EXCEPTION 'Existem % documento(s) do cliente pendente(s).', v_pend;
    END IF;
    IF v_info.assinatura_vendedora_em IS NULL THEN
      RAISE EXCEPTION 'Informe a data de assinatura da vendedora.';
    END IF;
    IF v_info.assinatura_compradora_em IS NULL THEN
      RAISE EXCEPTION 'Informe a data de assinatura da compradora.';
    END IF;
    IF COALESCE(btrim(v_info.contrato_assinado_url), '') = '' THEN
      RAISE EXCEPTION 'Anexe o PDF do contrato assinado pelas duas partes.';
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

  IF v_tipo = 'CONTRATO' AND v_oport IS NOT NULL THEN
    FOR r IN SELECT ov.veiculo_id FROM public.oportunidade_veiculos ov WHERE ov.oportunidade_id = v_oport LOOP
      UPDATE public.veiculos
         SET status_veiculo = 'EM_CONTRATACAO', updated_at = now()
       WHERE id = r.veiculo_id
         AND status_veiculo NOT IN ('EM_CONTRATACAO','PRONTO_PARA_ENTREGA','ENTREGA_AGENDADA','ENTREGUE','CANCELADO');
      PERFORM public.avaliar_gate_liberacao(r.veiculo_id);
    END LOOP;
  ELSE
    PERFORM public.avaliar_gate_liberacao(v_veiculo);
  END IF;
END $function$;

REVOKE ALL ON FUNCTION public.abrir_chamado_area(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.concluir_chamado_area(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abrir_chamado_area(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.concluir_chamado_area(uuid, text) TO authenticated;