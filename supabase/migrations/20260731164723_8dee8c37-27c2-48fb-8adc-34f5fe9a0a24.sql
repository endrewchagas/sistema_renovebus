-- =========================================================
-- Etapas 8 (Nota fiscal) e 9 (Entrega) + correção do gate
-- =========================================================

CREATE TABLE IF NOT EXISTS public.chamado_nf_info (
  chamado_id uuid PRIMARY KEY REFERENCES public.chamados(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id),
  data_entrega_agendada date,
  hora_entrega_agendada time,
  local_entrega text,
  recebedor_nome text,
  recebedor_cpf text,
  confirmacao_cliente text,
  numero_nf text,
  serie_nf text,
  data_emissao_nf date,
  valor_nf numeric,
  arquivo_nf_url text,
  justificativa_divergencia_data text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.chamado_entrega_info (
  chamado_id uuid PRIMARY KEY REFERENCES public.chamados(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id),
  data_entrega date,
  hora_entrega time,
  km_entrega text,
  recebedor_nome text,
  recebedor_cpf text,
  aceite_comprador boolean NOT NULL DEFAULT false,
  aceite_em timestamptz,
  assinatura_url text,
  termo_entrega_url text,
  observacoes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.entrega_checklist_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chamado_id uuid NOT NULL REFERENCES public.chamados(id) ON DELETE CASCADE,
  origem text NOT NULL,
  descricao text NOT NULL,
  conferido boolean NOT NULL DEFAULT false,
  divergencia text,
  foto_url text,
  ordem int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'entrega_checklist_origem_ck') THEN
    ALTER TABLE public.entrega_checklist_itens
      ADD CONSTRAINT entrega_checklist_origem_ck
      CHECK (origem IN ('PREPARACAO','ACESSORIO','DOCUMENTACAO','DEBITOS','FISCAL','GERAL'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS entrega_checklist_chamado_idx ON public.entrega_checklist_itens(chamado_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.chamado_nf_info TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chamado_entrega_info TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.entrega_checklist_itens TO authenticated;
GRANT ALL ON public.chamado_nf_info TO service_role;
GRANT ALL ON public.chamado_entrega_info TO service_role;
GRANT ALL ON public.entrega_checklist_itens TO service_role;

ALTER TABLE public.chamado_nf_info ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chamado_entrega_info ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entrega_checklist_itens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS nf_info_read ON public.chamado_nf_info;
CREATE POLICY nf_info_read ON public.chamado_nf_info FOR SELECT USING (public.is_authenticated_active());
DROP POLICY IF EXISTS nf_info_write ON public.chamado_nf_info;
CREATE POLICY nf_info_write ON public.chamado_nf_info FOR ALL
  USING (public.pode_editar_area('comercial')) WITH CHECK (public.pode_editar_area('comercial'));

DROP POLICY IF EXISTS entrega_info_read ON public.chamado_entrega_info;
CREATE POLICY entrega_info_read ON public.chamado_entrega_info FOR SELECT USING (public.is_authenticated_active());
DROP POLICY IF EXISTS entrega_info_write ON public.chamado_entrega_info;
CREATE POLICY entrega_info_write ON public.chamado_entrega_info FOR ALL
  USING (public.pode_editar_area('comercial')) WITH CHECK (public.pode_editar_area('comercial'));

DROP POLICY IF EXISTS entrega_checklist_read ON public.entrega_checklist_itens;
CREATE POLICY entrega_checklist_read ON public.entrega_checklist_itens FOR SELECT USING (public.is_authenticated_active());
DROP POLICY IF EXISTS entrega_checklist_write ON public.entrega_checklist_itens;
CREATE POLICY entrega_checklist_write ON public.entrega_checklist_itens FOR ALL
  USING (public.pode_editar_area('comercial')) WITH CHECK (public.pode_editar_area('comercial'));

DROP TRIGGER IF EXISTS touch_nf_info ON public.chamado_nf_info;
CREATE TRIGGER touch_nf_info BEFORE UPDATE ON public.chamado_nf_info
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
DROP TRIGGER IF EXISTS touch_entrega_info ON public.chamado_entrega_info;
CREATE TRIGGER touch_entrega_info BEFORE UPDATE ON public.chamado_entrega_info
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();
DROP TRIGGER IF EXISTS touch_entrega_checklist ON public.entrega_checklist_itens;
CREATE TRIGGER touch_entrega_checklist BEFORE UPDATE ON public.entrega_checklist_itens
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- ---------------------------------------------------------
-- PARTE 1 — Gate de liberação inclui o CONTRATO
-- ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.avaliar_gate_liberacao(p_veiculo uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_unidade int; v_oport uuid; v_fin boolean; v_ctr boolean;
BEGIN
  SELECT COUNT(DISTINCT tipo) INTO v_unidade FROM public.chamados
   WHERE veiculo_id = p_veiculo AND status = 'CONCLUIDO'
     AND tipo IN ('DOCUMENTACAO','MULTAS_DEBITOS','PREPARACAO');

  v_oport := public.oportunidade_do_veiculo(p_veiculo);

  SELECT EXISTS (SELECT 1 FROM public.chamados
                  WHERE tipo = 'FINANCEIRO' AND status = 'CONCLUIDO'
                    AND ((v_oport IS NOT NULL AND oportunidade_id = v_oport)
                      OR veiculo_id = p_veiculo))
    INTO v_fin;
  SELECT EXISTS (SELECT 1 FROM public.chamados
                  WHERE tipo = 'CONTRATO' AND status = 'CONCLUIDO'
                    AND ((v_oport IS NOT NULL AND oportunidade_id = v_oport)
                      OR veiculo_id = p_veiculo))
    INTO v_ctr;

  IF v_unidade = 3 AND v_fin AND v_ctr THEN
    UPDATE public.veiculos SET status_veiculo = 'PRONTO_PARA_ENTREGA', updated_at = now()
     WHERE id = p_veiculo
       AND status_veiculo NOT IN ('PRONTO_PARA_ENTREGA','ENTREGA_AGENDADA','ENTREGUE','CANCELADO');
    INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
    VALUES ('veiculo', p_veiculo, auth.uid(), 'gate_liberacao', 'status_veiculo', 'PRONTO_PARA_ENTREGA');
    RETURN true;
  END IF;
  RETURN false;
END $function$;

-- ---------------------------------------------------------
-- PARTE 4 — Checklist de entrega gerado pelo sistema
-- ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.gerar_checklist_entrega(p_chamado uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_veiculo uuid; v_ordem int := 0; v_acess text; v_item text;
  v_nf record; r record;
BEGIN
  SELECT veiculo_id INTO v_veiculo FROM public.chamados WHERE id = p_chamado;
  IF v_veiculo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;

  DELETE FROM public.entrega_checklist_itens WHERE chamado_id = p_chamado;

  FOR r IN
    SELECT pi.titulo, pi.servico
      FROM public.preparacao_itens pi
      JOIN public.chamados c ON c.id = pi.chamado_id
     WHERE c.veiculo_id = v_veiculo AND c.tipo = 'PREPARACAO' AND pi.executado = true
     ORDER BY pi.ordem
  LOOP
    v_ordem := v_ordem + 1;
    INSERT INTO public.entrega_checklist_itens (chamado_id, origem, descricao, ordem)
    VALUES (p_chamado, 'PREPARACAO', COALESCE(NULLIF(btrim(r.titulo), ''), r.servico, 'Serviço executado'), v_ordem);
  END LOOP;

  SELECT acessorios INTO v_acess FROM public.veiculos WHERE id = v_veiculo;
  IF COALESCE(btrim(v_acess), '') <> '' THEN
    FOREACH v_item IN ARRAY regexp_split_to_array(v_acess, '\s*[;,/]\s*|\n')
    LOOP
      IF btrim(v_item) <> '' THEN
        v_ordem := v_ordem + 1;
        INSERT INTO public.entrega_checklist_itens (chamado_id, origem, descricao, ordem)
        VALUES (p_chamado, 'ACESSORIO', btrim(v_item), v_ordem);
      END IF;
    END LOOP;
  END IF;

  v_ordem := v_ordem + 1;
  INSERT INTO public.entrega_checklist_itens (chamado_id, origem, descricao, ordem)
  VALUES (p_chamado, 'DOCUMENTACAO', 'Documentos de transferência entregues', v_ordem);

  v_ordem := v_ordem + 1;
  INSERT INTO public.entrega_checklist_itens (chamado_id, origem, descricao, ordem)
  VALUES (p_chamado, 'DEBITOS', 'Sem débitos, multas ou bloqueios pendentes', v_ordem);

  SELECT nf.numero_nf, nf.data_emissao_nf INTO v_nf
    FROM public.chamado_nf_info nf
    JOIN public.chamados c ON c.id = nf.chamado_id
   WHERE nf.veiculo_id = v_veiculo AND c.tipo = 'NOTA_FISCAL'
   ORDER BY c.concluido_em DESC NULLS LAST, c.aberto_em DESC
   LIMIT 1;

  v_ordem := v_ordem + 1;
  INSERT INTO public.entrega_checklist_itens (chamado_id, origem, descricao, ordem)
  VALUES (p_chamado, 'FISCAL',
          'Nota fiscal nº ' || COALESCE(v_nf.numero_nf, '—') ||
          ' emitida em ' || COALESCE(to_char(v_nf.data_emissao_nf, 'DD/MM/YYYY'), '—'),
          v_ordem);

  RETURN v_ordem;
END $function$;

REVOKE ALL ON FUNCTION public.gerar_checklist_entrega(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gerar_checklist_entrega(uuid) TO authenticated;

-- ---------------------------------------------------------
-- PARTE 3 — Abertura cria as linhas das etapas 8 e 9
-- ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.abrir_chamado_area(p_veiculo uuid, p_tipo text, p_observacoes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil; v_tipo chamado_tipo; v_codigo text; v_horas int;
  v_chamado uuid; v_existente uuid; v_orcamento uuid; v_oport uuid;
  v_tipo_cliente tipo_cliente; v_cliente_nome text; v_cliente_id uuid; v_valor numeric;
  v_qtd int; v_falta text[] := ARRAY[]::text[];
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode acionar as áreas.';
  END IF;
  IF p_tipo NOT IN ('DOCUMENTACAO','MULTAS_DEBITOS','FINANCEIRO','PREPARACAO','CONTRATO','NOTA_FISCAL','ENTREGA') THEN
    RAISE EXCEPTION 'Tipo de acionamento inválido.';
  END IF;
  v_tipo := p_tipo::chamado_tipo;
  v_oport := public.oportunidade_do_veiculo(p_veiculo);

  IF v_tipo = 'CONTRATO' THEN
    IF v_oport IS NULL THEN
      RAISE EXCEPTION 'Defina o cliente e o valor na análise de preço antes de gerar o contrato.';
    END IF;
    SELECT cliente_id, cliente_nome, tipo_cliente,
           COALESCE(valor_total_proposto, valor_proposto, 0)
      INTO v_cliente_id, v_cliente_nome, v_tipo_cliente, v_valor
      FROM public.oportunidades WHERE id = v_oport;
    IF (v_cliente_id IS NULL AND COALESCE(btrim(v_cliente_nome),'') = '') OR COALESCE(v_valor,0) <= 0 THEN
      RAISE EXCEPTION 'Defina o cliente e o valor na análise de preço antes de gerar o contrato.';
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

  IF v_tipo = 'NOTA_FISCAL' THEN
    IF NOT EXISTS (SELECT 1 FROM public.chamados
                    WHERE veiculo_id = p_veiculo AND tipo = 'DOCUMENTACAO' AND status = 'CONCLUIDO') THEN
      v_falta := v_falta || 'documentação concluída';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.chamados
                    WHERE veiculo_id = p_veiculo AND tipo = 'MULTAS_DEBITOS' AND status = 'CONCLUIDO') THEN
      v_falta := v_falta || 'multas e débitos concluídos';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.chamados
                    WHERE veiculo_id = p_veiculo AND tipo = 'PREPARACAO' AND status = 'CONCLUIDO') THEN
      v_falta := v_falta || 'preparação concluída';
    END IF;
    IF NOT public.tem_quitacao(v_oport, p_veiculo) THEN
      v_falta := v_falta || 'quitação integral confirmada pelo Financeiro';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.chamados
                    WHERE tipo = 'CONTRATO' AND status = 'CONCLUIDO'
                      AND ((v_oport IS NOT NULL AND oportunidade_id = v_oport)
                        OR (v_oport IS NULL AND veiculo_id = p_veiculo))) THEN
      v_falta := v_falta || 'contrato concluído';
    END IF;
    IF array_length(v_falta, 1) > 0 THEN
      RAISE EXCEPTION 'Nota fiscal bloqueada — falta: %.', array_to_string(v_falta, ', ');
    END IF;
    PERFORM public.avaliar_gate_liberacao(p_veiculo);
  END IF;

  IF v_tipo = 'ENTREGA' AND NOT EXISTS (
    SELECT 1 FROM public.chamados
     WHERE veiculo_id = p_veiculo AND tipo = 'NOTA_FISCAL' AND status = 'CONCLUIDO'
  ) THEN
    RAISE EXCEPTION 'Entrega bloqueada — a nota fiscal desta unidade ainda não foi emitida.';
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

  IF v_tipo = 'NOTA_FISCAL' THEN
    SELECT ov.valor_individual INTO v_valor
      FROM public.oportunidade_veiculos ov
     WHERE ov.veiculo_id = p_veiculo
       AND (v_oport IS NULL OR ov.oportunidade_id = v_oport)
     LIMIT 1;
    IF COALESCE(v_valor, 0) <= 0 THEN
      SELECT COALESCE(valor_de_venda, 0) INTO v_valor FROM public.veiculos WHERE id = p_veiculo;
    END IF;
    INSERT INTO public.chamado_nf_info (chamado_id, veiculo_id, valor_nf)
    VALUES (v_chamado, p_veiculo, NULLIF(COALESCE(v_valor, 0), 0))
    ON CONFLICT DO NOTHING;
  END IF;

  IF v_tipo = 'ENTREGA' THEN
    INSERT INTO public.chamado_entrega_info (chamado_id, veiculo_id)
    VALUES (v_chamado, p_veiculo) ON CONFLICT DO NOTHING;
    PERFORM public.gerar_checklist_entrega(v_chamado);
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
      INSERT INTO public.preparacao_itens (chamado_id, laudo_item_id, titulo, servico, custo_estimado, observacao, ordem)
      SELECT v_chamado, oi.id, oi.tipo_servico, oi.tipo_servico, COALESCE(oi.valor, 0), oi.observacao,
             ROW_NUMBER() OVER (ORDER BY oi.created_at)
        FROM public.orcamento_itens oi
       WHERE oi.orcamento_id = v_orcamento AND oi.classificacao_custo = 'CUSTO_MANUTENCAO';
    END IF;
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', v_chamado, v_uid, 'criacao', 'tipo', p_tipo);

  RETURN v_chamado;
END $function$;

-- ---------------------------------------------------------
-- PARTE 5 — Conclusão: NOTA_FISCAL aqui; ENTREGA só via registrar_entrega
-- ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.concluir_chamado_area(p_chamado uuid, p_comentario text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_tipo chamado_tipo; v_status chamado_status; v_veiculo uuid; v_oport uuid;
  v_n int; v_pend int; v_bloq boolean; v_total numeric; v_alvo numeric; v_recebido numeric;
  v_prev date; v_sem_foto int;
  v_info public.chamado_contrato_info%ROWTYPE;
  v_nf public.chamado_nf_info%ROWTYPE;
  r record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  SELECT tipo, status, veiculo_id, oportunidade_id INTO v_tipo, v_status, v_veiculo, v_oport
    FROM public.chamados WHERE id = p_chamado FOR UPDATE;
  IF v_tipo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Chamado já concluído.'; END IF;
  v_oport := COALESCE(v_oport, public.oportunidade_do_veiculo(v_veiculo));

  IF v_tipo = 'ENTREGA' THEN
    RAISE EXCEPTION 'A entrega é concluída pelo registro do aceite do comprador.';
  END IF;

  IF v_perfil <> 'administrador' THEN
    IF v_tipo = 'DOCUMENTACAO' AND v_perfil <> 'documentacao' THEN RAISE EXCEPTION 'Apenas a Documentação pode concluir este chamado.'; END IF;
    IF v_tipo = 'MULTAS_DEBITOS' AND v_perfil <> 'multas_debitos' THEN RAISE EXCEPTION 'Apenas Multas e Débitos pode concluir este chamado.'; END IF;
    IF v_tipo = 'FINANCEIRO' AND v_perfil <> 'financeiro' THEN RAISE EXCEPTION 'Apenas o Financeiro pode concluir este chamado.'; END IF;
    IF v_tipo = 'PREPARACAO' AND v_perfil <> 'manutencao' THEN RAISE EXCEPTION 'Apenas a Manutenção pode concluir este chamado.'; END IF;
    IF v_tipo = 'CONTRATO' AND v_perfil NOT IN ('comercial','gerente_comercial') THEN RAISE EXCEPTION 'Apenas o Comercial pode concluir o contrato.'; END IF;
    IF v_tipo = 'NOTA_FISCAL' AND v_perfil NOT IN ('comercial','gerente_comercial') THEN RAISE EXCEPTION 'Apenas o Comercial pode concluir a nota fiscal.'; END IF;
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

  ELSIF v_tipo = 'NOTA_FISCAL' THEN
    SELECT * INTO v_nf FROM public.chamado_nf_info WHERE chamado_id = p_chamado;
    IF v_nf.chamado_id IS NULL THEN RAISE EXCEPTION 'Dados da nota fiscal não encontrados.'; END IF;
    IF v_nf.data_entrega_agendada IS NULL OR v_nf.hora_entrega_agendada IS NULL
       OR COALESCE(btrim(v_nf.local_entrega),'') = ''
       OR COALESCE(btrim(v_nf.recebedor_nome),'') = ''
       OR COALESCE(btrim(v_nf.recebedor_cpf),'') = '' THEN
      RAISE EXCEPTION 'Complete o agendamento da entrega: data, hora, local e recebedor com nome e CPF.';
    END IF;
    IF COALESCE(btrim(v_nf.numero_nf),'') = '' OR v_nf.data_emissao_nf IS NULL
       OR COALESCE(v_nf.valor_nf,0) <= 0 THEN
      RAISE EXCEPTION 'Informe número, data de emissão e valor da nota fiscal.';
    END IF;
    IF v_nf.data_emissao_nf <> v_nf.data_entrega_agendada
       AND COALESCE(btrim(v_nf.justificativa_divergencia_data),'') = '' THEN
      RAISE EXCEPTION 'Justifique a divergência entre a data de emissão e a data agendada da entrega.';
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

  IF v_tipo = 'NOTA_FISCAL' THEN
    UPDATE public.veiculos SET status_veiculo = 'ENTREGA_AGENDADA', updated_at = now()
     WHERE id = v_veiculo AND status_veiculo NOT IN ('ENTREGUE','CANCELADO');
    RETURN;
  END IF;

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

-- ---------------------------------------------------------
-- PARTE 5 — Registro da entrega com aceite do comprador
-- ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_entrega(
  p_chamado uuid,
  p_recebedor_nome text,
  p_recebedor_cpf text,
  p_km text DEFAULT NULL,
  p_aceite boolean DEFAULT false
)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_tipo chamado_tipo; v_status chamado_status; v_veiculo uuid; v_oport uuid;
  v_pend int; v_restante int; v_div text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode registrar a entrega.';
  END IF;

  SELECT tipo, status, veiculo_id, oportunidade_id INTO v_tipo, v_status, v_veiculo, v_oport
    FROM public.chamados WHERE id = p_chamado FOR UPDATE;
  IF v_tipo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_tipo <> 'ENTREGA' THEN RAISE EXCEPTION 'Este chamado não é de entrega.'; END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Entrega já registrada.'; END IF;
  v_oport := COALESCE(v_oport, public.oportunidade_do_veiculo(v_veiculo));

  SELECT COUNT(*) INTO v_pend FROM public.entrega_checklist_itens
   WHERE chamado_id = p_chamado AND conferido = false
     AND COALESCE(btrim(divergencia), '') = '';
  IF v_pend > 0 THEN
    RAISE EXCEPTION 'Existem % item(ns) do checklist sem conferência nem divergência registrada.', v_pend;
  END IF;

  IF COALESCE(btrim(p_recebedor_nome),'') = '' OR COALESCE(btrim(p_recebedor_cpf),'') = '' THEN
    RAISE EXCEPTION 'Informe o nome e o CPF de quem recebeu o veículo.';
  END IF;
  IF NOT COALESCE(p_aceite, false) THEN
    RAISE EXCEPTION 'A entrega só é concluída com o aceite do comprador.';
  END IF;

  INSERT INTO public.chamado_entrega_info (chamado_id, veiculo_id) VALUES (p_chamado, v_veiculo)
  ON CONFLICT (chamado_id) DO NOTHING;

  UPDATE public.chamado_entrega_info
     SET recebedor_nome = btrim(p_recebedor_nome),
         recebedor_cpf = btrim(p_recebedor_cpf),
         km_entrega = COALESCE(NULLIF(btrim(p_km), ''), km_entrega),
         data_entrega = COALESCE(data_entrega, current_date),
         hora_entrega = COALESCE(hora_entrega, localtime),
         aceite_comprador = true,
         aceite_em = now(),
         updated_at = now()
   WHERE chamado_id = p_chamado;

  UPDATE public.chamados SET status = 'CONCLUIDO', concluido_em = now(),
         responsavel_id = COALESCE(responsavel_id, v_uid)
   WHERE id = p_chamado;

  UPDATE public.veiculos SET status_veiculo = 'ENTREGUE', updated_at = now() WHERE id = v_veiculo;

  PERFORM public.abrir_transferencia_pos_entrega(v_veiculo, current_date);

  IF v_oport IS NOT NULL THEN
    SELECT COUNT(*) INTO v_restante
      FROM public.oportunidade_veiculos ov
      JOIN public.veiculos v ON v.id = ov.veiculo_id
     WHERE ov.oportunidade_id = v_oport AND v.status_veiculo <> 'ENTREGUE';
    UPDATE public.oportunidades
       SET status_oportunidade = CASE WHEN v_restante > 0 THEN 'ENTREGA_PARCIAL' ELSE 'CONCLUIDA' END
     WHERE id = v_oport;
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', p_chamado, v_uid, 'entrega_registrada', 'status', 'CONCLUIDO');
  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('veiculo', v_veiculo, v_uid, 'entrega_registrada', 'status_veiculo', 'ENTREGUE');

  SELECT string_agg(descricao || ': ' || divergencia, '; ') INTO v_div
    FROM public.entrega_checklist_itens
   WHERE chamado_id = p_chamado AND COALESCE(btrim(divergencia), '') <> '';
  IF v_div IS NOT NULL THEN
    PERFORM public.notificar_perfis(
      ARRAY['comercial','gerente_comercial','manutencao']::app_perfil[],
      'entrega_divergencia',
      'Entrega concluída com divergências',
      v_div,
      'chamado', p_chamado, '/chamados/' || p_chamado, NULL);
  END IF;
END $function$;

REVOKE ALL ON FUNCTION public.registrar_entrega(uuid, text, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_entrega(uuid, text, text, text, boolean) TO authenticated;