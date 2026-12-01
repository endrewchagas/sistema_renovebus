-- 1. Colunas de versionamento (idempotente)
ALTER TABLE public.orcamentos
  ADD COLUMN IF NOT EXISTS versao integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS situacao_versao text NOT NULL DEFAULT 'VIGENTE',
  ADD COLUMN IF NOT EXISTS orcamento_anterior_id uuid,
  ADD COLUMN IF NOT EXISTS motivo_revisao motivo_revisao_orcamento,
  ADD COLUMN IF NOT EXISTS descricao_motivo text,
  ADD COLUMN IF NOT EXISTS solicitado_por_id uuid,
  ADD COLUMN IF NOT EXISTS solicitado_em timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_situacao_versao_check') THEN
    ALTER TABLE public.orcamentos
      ADD CONSTRAINT orcamentos_situacao_versao_check
      CHECK (situacao_versao IN ('VIGENTE','SUPERADA'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_anterior_fk') THEN
    ALTER TABLE public.orcamentos
      ADD CONSTRAINT orcamentos_anterior_fk FOREIGN KEY (orcamento_anterior_id)
      REFERENCES public.orcamentos(id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orcamentos_solicitado_por_fk') THEN
    ALTER TABLE public.orcamentos
      ADD CONSTRAINT orcamentos_solicitado_por_fk FOREIGN KEY (solicitado_por_id)
      REFERENCES public.profiles(id);
  END IF;
END $$;

-- 2. Dados existentes: v1 vigente, sem tocar em valores, itens ou vínculos
UPDATE public.orcamentos SET versao = 1 WHERE versao IS NULL OR versao = 0;
UPDATE public.orcamentos SET situacao_versao = 'VIGENTE'
 WHERE situacao_versao IS NULL OR situacao_versao NOT IN ('VIGENTE','SUPERADA');

-- 3. No máximo uma versão VIGENTE por veículo
CREATE UNIQUE INDEX IF NOT EXISTS orcamentos_vigente_por_veiculo
  ON public.orcamentos (veiculo_id)
  WHERE situacao_versao = 'VIGENTE' AND veiculo_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS orcamentos_veiculo_versao_idx
  ON public.orcamentos (veiculo_id, versao DESC);

-- 4. Trava de imutabilidade da versão superada
CREATE OR REPLACE FUNCTION public.tg_orcamento_superado_imutavel()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.situacao_versao = 'SUPERADA' THEN
      RAISE EXCEPTION 'Versão % do orçamento está SUPERADA e não pode ser excluída. Histórico de orçamento é imutável.', OLD.versao;
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.situacao_versao = 'SUPERADA' THEN
    RAISE EXCEPTION 'Versão % do orçamento está SUPERADA e não pode ser alterada. Crie uma nova versão.', OLD.versao;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_orcamento_superado_imutavel ON public.orcamentos;
CREATE TRIGGER trg_orcamento_superado_imutavel
  BEFORE UPDATE OR DELETE ON public.orcamentos
  FOR EACH ROW EXECUTE FUNCTION public.tg_orcamento_superado_imutavel();

CREATE OR REPLACE FUNCTION public.tg_orcamento_item_superado_imutavel()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE v_sit text; v_versao integer; v_orc uuid;
BEGIN
  v_orc := CASE WHEN TG_OP = 'DELETE' THEN OLD.orcamento_id ELSE NEW.orcamento_id END;
  SELECT situacao_versao, versao INTO v_sit, v_versao FROM public.orcamentos WHERE id = v_orc;
  IF v_sit = 'SUPERADA' THEN
    RAISE EXCEPTION 'Os itens da versão % do orçamento estão SUPERADOS e não podem ser alterados nem excluídos. Crie uma nova versão.', v_versao;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_orcamento_item_superado_imutavel ON public.orcamento_itens;
CREATE TRIGGER trg_orcamento_item_superado_imutavel
  BEFORE UPDATE OR DELETE ON public.orcamento_itens
  FOR EACH ROW EXECUTE FUNCTION public.tg_orcamento_item_superado_imutavel();

-- 5. Leituras passam a considerar apenas a versão VIGENTE
CREATE OR REPLACE FUNCTION public.tem_orcamento_concluido(_veiculo uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM public.orcamentos
                  WHERE veiculo_id = _veiculo
                    AND status = 'CONCLUIDO'
                    AND situacao_versao = 'VIGENTE')
$$;

-- 6. Espelhos de custo no veículo: só a versão VIGENTE escreve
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
  v_situacao text;
  v_versao integer;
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

  SELECT chamado_id, veiculo_id, status, responsavel_id, situacao_versao, versao
    INTO v_chamado, v_veiculo, v_status, v_resp, v_situacao, v_versao
    FROM public.orcamentos WHERE id = p_orcamento FOR UPDATE;
  IF v_veiculo IS NULL THEN RAISE EXCEPTION 'Orçamento não encontrado.'; END IF;
  IF v_situacao = 'SUPERADA' THEN
    RAISE EXCEPTION 'Versão % do orçamento está SUPERADA. Trabalhe na versão vigente.', v_versao;
  END IF;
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
         status_veiculo = CASE
           WHEN status_veiculo = 'EM_ORCAMENTO'
           THEN 'ORCAMENTO_CONCLUIDO'::veiculo_status
           ELSE status_veiculo
         END,
         updated_at = now()
   WHERE id = v_veiculo;

  IF v_chamado IS NOT NULL THEN
    UPDATE public.chamados SET status = 'CONCLUIDO', concluido_em = now() WHERE id = v_chamado;

    INSERT INTO public.comentarios (chamado_id, autor_id, texto)
    VALUES (v_chamado, v_uid,
      'Orçamento (v' || v_versao::text || ') concluído e devolvido ao Comercial. Precificado por ' || COALESCE(v_resp_nome, '—') ||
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
         ('veiculo', v_veiculo, v_uid, 'status', 'status_veiculo',
          (SELECT status_veiculo::text FROM public.veiculos WHERE id = v_veiculo));
END $function$;

-- 7. abrir_orcamento só reaproveita a versão vigente do chamado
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

  SELECT id INTO v_orcamento FROM public.orcamentos
   WHERE chamado_id = p_chamado AND situacao_versao = 'VIGENTE' LIMIT 1;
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