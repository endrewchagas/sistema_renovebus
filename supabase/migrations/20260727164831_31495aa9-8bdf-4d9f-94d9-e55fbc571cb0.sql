-- ENUMS
DO $$ BEGIN
  CREATE TYPE public.doc_item_status AS ENUM ('PENDENTE','EM_ANDAMENTO','CONCLUIDO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE public.debito_tipo AS ENUM ('MULTA','IPVA','LICENCIAMENTO','SEGURO','BLOQUEIO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE public.recebimento_tipo AS ENUM ('SINAL','QUITACAO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- DOCUMENTACAO
CREATE TABLE public.documentacao_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chamado_id uuid NOT NULL REFERENCES public.chamados(id) ON DELETE CASCADE,
  orgao text NOT NULL,
  uf text,
  status public.doc_item_status NOT NULL DEFAULT 'PENDENTE',
  concluido_em date,
  observacao text,
  ordem int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.documentacao_itens TO authenticated;
GRANT ALL ON public.documentacao_itens TO service_role;
ALTER TABLE public.documentacao_itens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "doc_itens_select" ON public.documentacao_itens FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "doc_itens_write" ON public.documentacao_itens FOR ALL TO authenticated
  USING (public.pode_editar_area('documentacao')) WITH CHECK (public.pode_editar_area('documentacao'));
CREATE TRIGGER trg_doc_itens_touch BEFORE UPDATE ON public.documentacao_itens
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- MULTAS E DEBITOS
CREATE TABLE public.debitos_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chamado_id uuid NOT NULL REFERENCES public.chamados(id) ON DELETE CASCADE,
  tipo public.debito_tipo NOT NULL,
  orgao text,
  uf text,
  valor numeric NOT NULL DEFAULT 0,
  forma_pagamento text,
  status public.doc_item_status NOT NULL DEFAULT 'PENDENTE',
  comprovante_url text,
  observacao text,
  ordem int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.debitos_itens TO authenticated;
GRANT ALL ON public.debitos_itens TO service_role;
ALTER TABLE public.debitos_itens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "debitos_select" ON public.debitos_itens FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "debitos_write" ON public.debitos_itens FOR ALL TO authenticated
  USING (public.pode_editar_area('multas_debitos')) WITH CHECK (public.pode_editar_area('multas_debitos'));
CREATE TRIGGER trg_debitos_touch BEFORE UPDATE ON public.debitos_itens
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

CREATE TABLE public.chamado_multas_info (
  chamado_id uuid PRIMARY KEY REFERENCES public.chamados(id) ON DELETE CASCADE,
  bloqueio_impeditivo boolean NOT NULL DEFAULT false,
  bloqueio_descricao text,
  observacoes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chamado_multas_info TO authenticated;
GRANT ALL ON public.chamado_multas_info TO service_role;
ALTER TABLE public.chamado_multas_info ENABLE ROW LEVEL SECURITY;
CREATE POLICY "multas_info_select" ON public.chamado_multas_info FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "multas_info_write" ON public.chamado_multas_info FOR ALL TO authenticated
  USING (public.pode_editar_area('multas_debitos')) WITH CHECK (public.pode_editar_area('multas_debitos'));
CREATE TRIGGER trg_multas_info_touch BEFORE UPDATE ON public.chamado_multas_info
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- FINANCEIRO
CREATE TABLE public.recebimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chamado_id uuid NOT NULL REFERENCES public.chamados(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  tipo public.recebimento_tipo NOT NULL,
  valor numeric NOT NULL,
  data_recebimento date NOT NULL DEFAULT current_date,
  comprovante_url text,
  observacao text,
  registrado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recebimentos TO authenticated;
GRANT ALL ON public.recebimentos TO service_role;
ALTER TABLE public.recebimentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "recebimentos_select" ON public.recebimentos FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "recebimentos_write" ON public.recebimentos FOR ALL TO authenticated
  USING (public.pode_editar_area('financeiro')) WITH CHECK (public.pode_editar_area('financeiro'));

-- PREPARACAO
CREATE TABLE public.preparacao_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chamado_id uuid NOT NULL REFERENCES public.chamados(id) ON DELETE CASCADE,
  laudo_item_id uuid,
  codigo text,
  titulo text NOT NULL,
  severidade text,
  servico text,
  custo_estimado numeric DEFAULT 0,
  custo_realizado numeric,
  executado boolean NOT NULL DEFAULT false,
  observacao text,
  ordem int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.preparacao_itens TO authenticated;
GRANT ALL ON public.preparacao_itens TO service_role;
ALTER TABLE public.preparacao_itens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "prep_itens_select" ON public.preparacao_itens FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "prep_itens_write" ON public.preparacao_itens FOR ALL TO authenticated
  USING (public.pode_editar_area('manutencao')) WITH CHECK (public.pode_editar_area('manutencao'));
CREATE TRIGGER trg_prep_itens_touch BEFORE UPDATE ON public.preparacao_itens
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- ABRIR CHAMADO POR AREA (Comercial)
CREATE OR REPLACE FUNCTION public.abrir_chamado_area(p_veiculo uuid, p_tipo text, p_observacoes text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_tipo chamado_tipo;
  v_codigo text;
  v_horas int;
  v_chamado uuid;
  v_existente uuid;
  v_fin int;
  v_laudo uuid;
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

  SELECT id INTO v_existente FROM public.chamados
   WHERE veiculo_id = p_veiculo AND tipo = v_tipo
     AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO') LIMIT 1;
  IF v_existente IS NOT NULL THEN RETURN v_existente; END IF;

  IF v_tipo = 'PREPARACAO' THEN
    SELECT COUNT(*) INTO v_fin FROM public.chamados
     WHERE veiculo_id = p_veiculo AND tipo = 'FINANCEIRO' AND status = 'CONCLUIDO';
    IF v_fin = 0 THEN
      RAISE EXCEPTION 'Aguardando confirmação de sinal ou quitação pelo Financeiro.';
    END IF;
  END IF;

  SELECT prazo_horas INTO v_horas FROM public.config_sla WHERE tipo_chamado = v_tipo;
  v_codigo := public.proximo_codigo('CH');

  INSERT INTO public.chamados (codigo, veiculo_id, tipo, solicitante_id, status, aberto_em, prazo_sla, observacoes)
  VALUES (v_codigo, p_veiculo, v_tipo, v_uid, 'ABERTO', now(),
          CASE WHEN v_horas IS NOT NULL THEN now() + make_interval(hours => v_horas) END, p_observacoes)
  RETURNING id INTO v_chamado;

  IF v_tipo = 'MULTAS_DEBITOS' THEN
    INSERT INTO public.chamado_multas_info (chamado_id) VALUES (v_chamado) ON CONFLICT DO NOTHING;
  END IF;

  IF v_tipo = 'PREPARACAO' THEN
    SELECT id INTO v_laudo FROM public.laudos
      WHERE veiculo_id = p_veiculo AND status = 'CONCLUIDO'
      ORDER BY updated_at DESC LIMIT 1;
    IF v_laudo IS NOT NULL THEN
      INSERT INTO public.preparacao_itens (chamado_id, laudo_item_id, codigo, titulo, severidade, servico, custo_estimado, ordem)
      SELECT v_chamado, li.id, li.codigo, COALESCE(li.titulo, li.localizacao, 'Item'),
             li.severidade::text, li.servico_sugerido, COALESCE(li.custo_estimado, 0), li.ordem
        FROM public.laudo_itens li
       WHERE li.laudo_id = v_laudo AND li.severidade IN ('REGULAR','RUIM');
    END IF;
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', v_chamado, v_uid, 'criacao', 'tipo', p_tipo);

  RETURN v_chamado;
END $$;

-- LIBERAR VEICULO SE AS 4 TRILHAS ESTIVEREM CONCLUIDAS
CREATE OR REPLACE FUNCTION public.avaliar_gate_liberacao(p_veiculo uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ok int;
BEGIN
  SELECT COUNT(DISTINCT tipo) INTO v_ok FROM public.chamados
   WHERE veiculo_id = p_veiculo AND status = 'CONCLUIDO'
     AND tipo IN ('DOCUMENTACAO','MULTAS_DEBITOS','FINANCEIRO','PREPARACAO');
  IF v_ok = 4 THEN
    UPDATE public.veiculos SET status_veiculo = 'PRONTO_PARA_ENTREGA', updated_at = now()
     WHERE id = p_veiculo AND status_veiculo <> 'PRONTO_PARA_ENTREGA';
    INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
    VALUES ('veiculo', p_veiculo, auth.uid(), 'gate_liberacao', 'status_veiculo', 'PRONTO_PARA_ENTREGA');
    RETURN true;
  END IF;
  RETURN false;
END $$;

-- CONCLUIR CHAMADO DE AREA COM VALIDACOES
CREATE OR REPLACE FUNCTION public.concluir_chamado_area(p_chamado uuid, p_comentario text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_tipo chamado_tipo;
  v_status chamado_status;
  v_veiculo uuid;
  v_n int;
  v_pend int;
  v_bloq boolean;
  v_total numeric;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  SELECT tipo, status, veiculo_id INTO v_tipo, v_status, v_veiculo
    FROM public.chamados WHERE id = p_chamado FOR UPDATE;
  IF v_tipo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Chamado já concluído.'; END IF;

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
    SELECT COUNT(*) INTO v_n FROM public.recebimentos WHERE chamado_id = p_chamado;
    IF v_n = 0 THEN RAISE EXCEPTION 'Registre o recebimento antes de concluir.'; END IF;

  ELSIF v_tipo = 'PREPARACAO' THEN
    SELECT COUNT(*) INTO v_pend FROM public.preparacao_itens
      WHERE chamado_id = p_chamado AND (executado = false OR custo_realizado IS NULL);
    IF v_pend > 0 THEN RAISE EXCEPTION 'Existem % item(ns) sem execução ou sem custo realizado.', v_pend; END IF;
    SELECT COALESCE(SUM(custo_realizado),0) INTO v_total FROM public.preparacao_itens WHERE chamado_id = p_chamado;
    UPDATE public.veiculos SET custo_preparacao_realizado = v_total, updated_at = now() WHERE id = v_veiculo;
  END IF;

  UPDATE public.chamados SET status = 'CONCLUIDO', concluido_em = now(),
         responsavel_id = COALESCE(responsavel_id, v_uid)
   WHERE id = p_chamado;

  IF p_comentario IS NOT NULL AND btrim(p_comentario) <> '' THEN
    INSERT INTO public.comentarios (chamado_id, autor_id, texto) VALUES (p_chamado, v_uid, p_comentario);
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', p_chamado, v_uid, 'conclusao', 'status', 'CONCLUIDO');

  PERFORM public.avaliar_gate_liberacao(v_veiculo);
END $$;

-- CONFIRMAR RECEBIMENTO (Financeiro)
CREATE OR REPLACE FUNCTION public.confirmar_recebimento(
  p_chamado uuid, p_tipo text, p_valor numeric, p_data date, p_comprovante text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_veiculo uuid;
  v_tipo chamado_tipo;
  v_id uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('financeiro','administrador') THEN
    RAISE EXCEPTION 'Apenas o Financeiro pode confirmar recebimentos.';
  END IF;
  IF p_tipo NOT IN ('SINAL','QUITACAO') THEN RAISE EXCEPTION 'Tipo de recebimento inválido.'; END IF;
  IF p_valor IS NULL OR p_valor <= 0 THEN RAISE EXCEPTION 'Informe um valor válido.'; END IF;

  SELECT veiculo_id, tipo INTO v_veiculo, v_tipo FROM public.chamados WHERE id = p_chamado;
  IF v_veiculo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_tipo <> 'FINANCEIRO' THEN RAISE EXCEPTION 'Chamado não é do tipo Financeiro.'; END IF;

  INSERT INTO public.recebimentos (chamado_id, veiculo_id, tipo, valor, data_recebimento, comprovante_url, registrado_por)
  VALUES (p_chamado, v_veiculo, p_tipo::recebimento_tipo, p_valor, COALESCE(p_data, current_date), p_comprovante, v_uid)
  RETURNING id INTO v_id;

  UPDATE public.chamados SET status = 'CONCLUIDO', concluido_em = now(),
         responsavel_id = COALESCE(responsavel_id, v_uid)
   WHERE id = p_chamado;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('chamado', p_chamado, v_uid, 'recebimento', p_tipo, p_valor::text);

  PERFORM public.avaliar_gate_liberacao(v_veiculo);
  RETURN v_id;
END $$;

INSERT INTO public.config_sla (tipo_chamado, prazo_horas)
SELECT t, 72 FROM (VALUES ('DOCUMENTACAO'::chamado_tipo),('MULTAS_DEBITOS'::chamado_tipo),('FINANCEIRO'::chamado_tipo),('PREPARACAO'::chamado_tipo)) AS x(t)
WHERE NOT EXISTS (SELECT 1 FROM public.config_sla c WHERE c.tipo_chamado = x.t);