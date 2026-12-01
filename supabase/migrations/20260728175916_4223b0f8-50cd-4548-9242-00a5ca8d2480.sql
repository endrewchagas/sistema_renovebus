-- 1. Enum de classificação de custo
CREATE TYPE public.classificacao_custo AS ENUM ('CUSTO_COMERCIAL','CUSTO_MANUTENCAO');

-- 2. laudos -> orcamentos (tabelas legadas da vistoria são removidas)
DROP TABLE IF EXISTS public.laudo_custos CASCADE;
DROP TABLE IF EXISTS public.laudo_fotos CASCADE;

ALTER TABLE public.laudos RENAME TO orcamentos;
ALTER TABLE public.orcamentos RENAME COLUMN inspetor_id TO responsavel_id;
ALTER TABLE public.orcamentos RENAME COLUMN data_vistoria TO data_orcamento;
ALTER TABLE public.orcamentos RENAME COLUMN valor_total_orcado TO valor_total;

ALTER TABLE public.orcamentos
  ADD COLUMN subtotal_custo_comercial numeric NOT NULL DEFAULT 0,
  ADD COLUMN subtotal_custo_manutencao numeric NOT NULL DEFAULT 0;

UPDATE public.orcamentos SET valor_total = COALESCE(valor_total, 0);
ALTER TABLE public.orcamentos ALTER COLUMN valor_total SET DEFAULT 0;
ALTER TABLE public.orcamentos ALTER COLUMN valor_total SET NOT NULL;
UPDATE public.orcamentos SET subtotal_custo_manutencao = COALESCE(valor_total, 0);

UPDATE public.orcamentos SET status = upper(status);
UPDATE public.orcamentos SET status = 'RASCUNHO' WHERE status NOT IN ('RASCUNHO','CONCLUIDO');
ALTER TABLE public.orcamentos ALTER COLUMN status SET DEFAULT 'RASCUNHO';
ALTER TABLE public.orcamentos ADD CONSTRAINT orcamentos_status_check CHECK (status IN ('RASCUNHO','CONCLUIDO'));
ALTER TABLE public.orcamentos ALTER COLUMN data_orcamento SET DEFAULT current_date;

ALTER TABLE public.orcamentos
  DROP COLUMN IF EXISTS numero_lti,
  DROP COLUMN IF EXISTS prefixo,
  DROP COLUMN IF EXISTS placa,
  DROP COLUMN IF EXISTS modelo_chassi,
  DROP COLUMN IF EXISTS quilometragem,
  DROP COLUMN IF EXISTS inspetor,
  DROP COLUMN IF EXISTS cliente,
  DROP COLUMN IF EXISTS parecer,
  DROP COLUMN IF EXISTS pedido_id,
  DROP COLUMN IF EXISTS user_id;

ALTER POLICY "laudos leitura autenticada" ON public.orcamentos RENAME TO "orcamentos leitura autenticada";
ALTER POLICY "laudos insert manutencao" ON public.orcamentos RENAME TO "orcamentos insert manutencao";
ALTER POLICY "laudos update manutencao" ON public.orcamentos RENAME TO "orcamentos update manutencao";
ALTER POLICY "laudos delete manutencao" ON public.orcamentos RENAME TO "orcamentos delete manutencao";

-- 3. laudo_itens -> orcamento_itens
ALTER TABLE public.laudo_itens RENAME TO orcamento_itens;
ALTER TABLE public.orcamento_itens RENAME COLUMN laudo_id TO orcamento_id;

ALTER TABLE public.orcamento_itens
  ADD COLUMN tipo_servico text,
  ADD COLUMN classificacao_custo public.classificacao_custo,
  ADD COLUMN valor numeric NOT NULL DEFAULT 0;

UPDATE public.orcamento_itens
   SET tipo_servico = NULLIF(btrim(COALESCE(servico_sugerido, titulo, localizacao, '')), ''),
       classificacao_custo = 'CUSTO_MANUTENCAO',
       valor = COALESCE(custo_realizado, custo_estimado, 0);

DELETE FROM public.orcamento_itens WHERE valor <= 0 OR tipo_servico IS NULL;

ALTER TABLE public.orcamento_itens
  DROP COLUMN IF EXISTS bloco,
  DROP COLUMN IF EXISTS localizacao,
  DROP COLUMN IF EXISTS ocorrencia,
  DROP COLUMN IF EXISTS severidade,
  DROP COLUMN IF EXISTS servico_sugerido,
  DROP COLUMN IF EXISTS custo_estimado,
  DROP COLUMN IF EXISTS custo_realizado,
  DROP COLUMN IF EXISTS codigo,
  DROP COLUMN IF EXISTS titulo,
  DROP COLUMN IF EXISTS descricao,
  DROP COLUMN IF EXISTS estado,
  DROP COLUMN IF EXISTS ordem;

ALTER TABLE public.orcamento_itens ALTER COLUMN tipo_servico SET NOT NULL;
ALTER TABLE public.orcamento_itens ALTER COLUMN classificacao_custo SET NOT NULL;
ALTER TABLE public.orcamento_itens ALTER COLUMN classificacao_custo SET DEFAULT 'CUSTO_MANUTENCAO';

ALTER POLICY "itens leitura autenticada" ON public.orcamento_itens RENAME TO "orcamento itens leitura autenticada";
ALTER POLICY "itens insert manutencao" ON public.orcamento_itens RENAME TO "orcamento itens insert manutencao";
ALTER POLICY "itens update manutencao" ON public.orcamento_itens RENAME TO "orcamento itens update manutencao";
ALTER POLICY "itens delete manutencao" ON public.orcamento_itens RENAME TO "orcamento itens delete manutencao";

CREATE INDEX IF NOT EXISTS idx_orcamento_itens_orcamento ON public.orcamento_itens(orcamento_id);

-- 4. Vínculo item <-> foto (anexo do chamado)
CREATE TABLE public.orcamento_item_anexos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_item_id uuid NOT NULL REFERENCES public.orcamento_itens(id) ON DELETE CASCADE,
  anexo_id uuid NOT NULL REFERENCES public.anexos(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (orcamento_item_id, anexo_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.orcamento_item_anexos TO authenticated;
GRANT ALL ON public.orcamento_item_anexos TO service_role;
ALTER TABLE public.orcamento_item_anexos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "vinculo leitura autenticada" ON public.orcamento_item_anexos
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "vinculo insert manutencao" ON public.orcamento_item_anexos
  FOR INSERT TO authenticated WITH CHECK (public.pode_editar_area('manutencao'::app_area));
CREATE POLICY "vinculo delete manutencao" ON public.orcamento_item_anexos
  FOR DELETE TO authenticated USING (public.pode_editar_area('manutencao'::app_area));

CREATE INDEX IF NOT EXISTS idx_orcamento_item_anexos_item ON public.orcamento_item_anexos(orcamento_item_id);

-- 5. veiculos: custos separados
ALTER TABLE public.veiculos
  ADD COLUMN IF NOT EXISTS custo_comercial_orcado numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS custo_manutencao_orcado numeric NOT NULL DEFAULT 0;

UPDATE public.veiculos
   SET custo_manutencao_orcado = COALESCE(custo_preparacao_orcado, 0)
 WHERE COALESCE(custo_preparacao_orcado, 0) > 0;

-- 6. Funções
DROP FUNCTION IF EXISTS public.abrir_laudo_vistoria(uuid);
DROP FUNCTION IF EXISTS public.concluir_laudo(uuid);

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
  VALUES (p_chamado, v_veiculo, v_uid, current_date, 'RASCUNHO')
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

  SELECT chamado_id, veiculo_id, status INTO v_chamado, v_veiculo, v_status
    FROM public.orcamentos WHERE id = p_orcamento FOR UPDATE;
  IF v_veiculo IS NULL THEN RAISE EXCEPTION 'Orçamento não encontrado.'; END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Orçamento já concluído.'; END IF;

  SELECT COUNT(*) INTO v_n FROM public.orcamento_itens WHERE orcamento_id = p_orcamento AND valor > 0;
  IF v_n = 0 THEN RAISE EXCEPTION 'Inclua ao menos um serviço com valor no orçamento.'; END IF;

  SELECT COALESCE(SUM(valor) FILTER (WHERE classificacao_custo = 'CUSTO_COMERCIAL'), 0),
         COALESCE(SUM(valor) FILTER (WHERE classificacao_custo = 'CUSTO_MANUTENCAO'), 0)
    INTO v_com, v_man
    FROM public.orcamento_itens WHERE orcamento_id = p_orcamento;
  v_total := v_com + v_man;

  UPDATE public.orcamentos
     SET status = 'CONCLUIDO',
         subtotal_custo_comercial = v_com,
         subtotal_custo_manutencao = v_man,
         valor_total = v_total,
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
      'Orçamento concluído e devolvido ao Comercial. Custo comercial: R$ ' ||
      to_char(v_com, 'FM999G999G990D00') || ' · Custo manutenção: R$ ' ||
      to_char(v_man, 'FM999G999G990D00') || ' · Total: R$ ' || to_char(v_total, 'FM999G999G990D00') || '.');

    INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
    VALUES ('chamado', v_chamado, v_uid, 'conclusao', 'status', 'CONCLUIDO');
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('orcamento', p_orcamento, v_uid, 'conclusao', 'valor_total', v_total::text),
         ('veiculo', v_veiculo, v_uid, 'status', 'status_veiculo', 'ORCAMENTO_CONCLUIDO');
END $function$;

CREATE OR REPLACE FUNCTION public.abrir_chamado_area(p_veiculo uuid, p_tipo text, p_observacoes text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_tipo chamado_tipo;
  v_codigo text;
  v_horas int;
  v_chamado uuid;
  v_existente uuid;
  v_fin int;
  v_orcamento uuid;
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

CREATE OR REPLACE FUNCTION public.mover_pedido(p_pedido uuid, p_novo_status text, p_comentario text DEFAULT NULL::text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_area app_area;
  v_status_atual text;
  v_area_requerida app_area;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;

  v_area := public.get_area(v_uid);
  IF v_area IS NULL THEN RAISE EXCEPTION 'Perfil inativo ou sem área definida.'; END IF;

  SELECT status INTO v_status_atual FROM public.pedidos WHERE id = p_pedido FOR UPDATE;
  IF v_status_atual IS NULL THEN RAISE EXCEPTION 'Pedido não encontrado.'; END IF;

  IF v_status_atual = 'RASCUNHO' AND p_novo_status IN ('SOLICITADO','CANCELADO') THEN
    v_area_requerida := 'comercial';
  ELSIF v_status_atual = 'SOLICITADO' AND p_novo_status IN ('EM_ANALISE','AGUARDANDO_INFO') THEN
    v_area_requerida := 'manutencao';
  ELSIF v_status_atual = 'EM_ANALISE' AND p_novo_status IN ('LAUDO_EMITIDO','AGUARDANDO_INFO') THEN
    v_area_requerida := 'manutencao';
  ELSIF v_status_atual = 'AGUARDANDO_INFO' AND p_novo_status IN ('SOLICITADO','CANCELADO') THEN
    v_area_requerida := 'comercial';
  ELSIF v_status_atual = 'LAUDO_EMITIDO' AND p_novo_status IN ('APROVADO','REPROVADO','EM_ANALISE') THEN
    v_area_requerida := 'comercial';
  ELSE
    RAISE EXCEPTION 'Transição inválida: de "%" para "%".', v_status_atual, p_novo_status;
  END IF;

  IF v_area <> v_area_requerida AND v_area <> 'admin' THEN
    RAISE EXCEPTION 'Sua área ("%") não pode mover o pedido de "%" para "%". Requer área "%".',
      v_area, v_status_atual, p_novo_status, v_area_requerida;
  END IF;

  IF p_novo_status = 'EM_ANALISE' THEN
    UPDATE public.pedidos SET responsavel_id = v_uid WHERE id = p_pedido;
  END IF;

  UPDATE public.pedidos SET status = p_novo_status, updated_at = now() WHERE id = p_pedido;

  INSERT INTO public.pedido_eventos (pedido_id, de_status, para_status, autor_id, comentario)
  VALUES (p_pedido, v_status_atual, p_novo_status, v_uid, p_comentario);
END $function$;

DROP FUNCTION IF EXISTS public.tg_laudo_foto_auditoria();

CREATE OR REPLACE FUNCTION public.tg_laudo_auditoria()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.auditar('orcamento', NEW.id, 'criacao', 'status', NULL, NEW.status);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM public.auditar('orcamento', NEW.id, 'status', 'status', OLD.status, NEW.status);
  END IF;
  RETURN NEW;
END $function$;

REVOKE ALL ON FUNCTION public.abrir_orcamento(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.concluir_orcamento(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.abrir_orcamento(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.concluir_orcamento(uuid) TO authenticated;