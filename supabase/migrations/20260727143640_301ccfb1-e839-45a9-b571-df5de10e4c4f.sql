CREATE TABLE public.config_alcadas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nivel text NOT NULL UNIQUE,
  desconto_maximo_percentual numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.config_alcadas TO authenticated;
GRANT ALL ON public.config_alcadas TO service_role;

ALTER TABLE public.config_alcadas ENABLE ROW LEVEL SECURITY;

CREATE POLICY "alcadas leitura autenticada" ON public.config_alcadas
  FOR SELECT TO authenticated USING (public.is_authenticated_active());

CREATE POLICY "alcadas escrita admin" ON public.config_alcadas
  FOR ALL TO authenticated
  USING (public.pode_editar_area('admin'::public.app_area))
  WITH CHECK (public.pode_editar_area('admin'::public.app_area));

CREATE TRIGGER trg_config_alcadas_updated BEFORE UPDATE ON public.config_alcadas
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

INSERT INTO public.config_alcadas (nivel, desconto_maximo_percentual) VALUES
  ('COMERCIAL', 5),
  ('GERENTE_COMERCIAL', 12),
  ('DIRETORIA', 100);

-- Aprovações agora podem ser por veículo
ALTER TABLE public.aprovacoes
  ALTER COLUMN oportunidade_id DROP NOT NULL,
  ADD COLUMN veiculo_id uuid REFERENCES public.veiculos(id) ON DELETE CASCADE,
  ADD COLUMN solicitante_id uuid,
  ADD COLUMN cliente_nome text,
  ADD COLUMN preco_ata numeric,
  ADD COLUMN custo_preparacao numeric,
  ADD COLUMN preco_sugerido numeric,
  ADD COLUMN valor_proposto numeric,
  ADD COLUMN desconto_percentual numeric,
  ADD COLUMN margem_valor numeric,
  ADD COLUMN margem_percentual numeric,
  ADD COLUMN comentario_decisao text;

CREATE INDEX IF NOT EXISTS idx_aprovacoes_veiculo ON public.aprovacoes(veiculo_id);
CREATE INDEX IF NOT EXISTS idx_aprovacoes_decisao ON public.aprovacoes(decisao);

CREATE OR REPLACE FUNCTION public.propor_valor_venda(
  p_veiculo uuid,
  p_valor numeric,
  p_cliente text DEFAULT NULL,
  p_justificativa text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_ata numeric; v_custo numeric; v_sug numeric;
  v_desc numeric; v_margem numeric; v_margem_pct numeric;
  v_limite numeric; v_nivel aprovacao_nivel; v_ap uuid;
  v_pendente uuid; v_status veiculo_status;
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

  SELECT id INTO v_pendente FROM public.aprovacoes
   WHERE veiculo_id = p_veiculo AND decisao = 'PENDENTE' LIMIT 1;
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
    desconto_percentual, margem_valor, margem_percentual)
  VALUES (p_veiculo, v_nivel, 'PENDENTE', p_justificativa, v_uid, p_cliente,
    v_ata, v_custo, v_sug, p_valor, v_desc, v_margem, v_margem_pct)
  RETURNING id INTO v_ap;

  UPDATE public.veiculos
     SET valor_de_venda = p_valor, desconto_pct = v_desc, preco_sugerido_venda = v_sug,
         status_veiculo = 'AGUARDANDO_APROVACAO', updated_at = now()
   WHERE id = p_veiculo;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
  VALUES ('veiculo', p_veiculo, v_uid, 'solicitacao_aprovacao', 'desconto_pct', NULL, v_desc::text),
         ('veiculo', p_veiculo, v_uid, 'status', 'status_veiculo', v_status::text, 'AGUARDANDO_APROVACAO');

  RETURN jsonb_build_object('aprovacao_necessaria', true, 'aprovacao_id', v_ap,
                            'nivel', v_nivel::text, 'desconto', v_desc, 'limite', v_limite);
END $$;

CREATE OR REPLACE FUNCTION public.decidir_aprovacao(
  p_aprovacao uuid,
  p_decisao text,
  p_comentario text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_nivel aprovacao_nivel;
  v_veiculo uuid;
  v_decisao_atual aprovacao_decisao;
  v_novo_status veiculo_status;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  IF p_comentario IS NULL OR btrim(p_comentario) = '' THEN
    RAISE EXCEPTION 'Comentário é obrigatório na decisão.';
  END IF;
  IF p_decisao NOT IN ('APROVADO','REPROVADO') THEN RAISE EXCEPTION 'Decisão inválida.'; END IF;

  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  SELECT nivel, veiculo_id, decisao INTO v_nivel, v_veiculo, v_decisao_atual
    FROM public.aprovacoes WHERE id = p_aprovacao FOR UPDATE;
  IF v_nivel IS NULL THEN RAISE EXCEPTION 'Solicitação não encontrada.'; END IF;
  IF v_decisao_atual <> 'PENDENTE' THEN RAISE EXCEPTION 'Solicitação já decidida.'; END IF;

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
END $$;

GRANT EXECUTE ON FUNCTION public.propor_valor_venda(uuid, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decidir_aprovacao(uuid, text, text) TO authenticated;