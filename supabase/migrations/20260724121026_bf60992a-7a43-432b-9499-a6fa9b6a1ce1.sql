
-- Seed SLA default para ORCAMENTO (48h) caso não exista
INSERT INTO public.config_sla (tipo_chamado, prazo_horas)
SELECT 'ORCAMENTO'::chamado_tipo, 48
WHERE NOT EXISTS (SELECT 1 FROM public.config_sla WHERE tipo_chamado='ORCAMENTO');

-- Evita 2 chamados ORCAMENTO abertos para o mesmo veículo
CREATE UNIQUE INDEX IF NOT EXISTS uq_chamado_orcamento_aberto
  ON public.chamados (veiculo_id)
  WHERE tipo='ORCAMENTO' AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO');

CREATE INDEX IF NOT EXISTS idx_comentarios_chamado ON public.comentarios (chamado_id, criado_em);
CREATE INDEX IF NOT EXISTS idx_anexos_entidade ON public.anexos (entidade_tipo, entidade_id);

-- RPC: solicitar orçamento à manutenção
CREATE OR REPLACE FUNCTION public.solicitar_orcamento(
  p_veiculo uuid,
  p_observacoes text,
  p_prazo_desejado date,
  p_fotos jsonb DEFAULT '[]'::jsonb
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_codigo text;
  v_horas int;
  v_chamado uuid;
  v_ja_aberto uuid;
  v_status_atual public.veiculo_status;
  v_foto jsonb;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;

  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o perfil Comercial pode solicitar orçamento.';
  END IF;

  SELECT status_veiculo INTO v_status_atual FROM public.veiculos WHERE id = p_veiculo FOR UPDATE;
  IF v_status_atual IS NULL THEN RAISE EXCEPTION 'Veículo não encontrado.'; END IF;

  SELECT id INTO v_ja_aberto FROM public.chamados
   WHERE veiculo_id = p_veiculo AND tipo='ORCAMENTO'
     AND status IN ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO')
   LIMIT 1;
  IF v_ja_aberto IS NOT NULL THEN
    RAISE EXCEPTION 'Já existe um chamado de orçamento em aberto para este veículo (%).', v_ja_aberto;
  END IF;

  SELECT prazo_horas INTO v_horas FROM public.config_sla WHERE tipo_chamado='ORCAMENTO';
  v_codigo := public.proximo_codigo('CH');

  INSERT INTO public.chamados (codigo, veiculo_id, tipo, solicitante_id, status, aberto_em, prazo_sla, observacoes)
  VALUES (v_codigo, p_veiculo, 'ORCAMENTO', v_uid, 'ABERTO', now(),
          CASE WHEN v_horas IS NOT NULL THEN now() + make_interval(hours => v_horas) END,
          p_observacoes)
  RETURNING id INTO v_chamado;

  IF p_fotos IS NOT NULL THEN
    FOR v_foto IN SELECT * FROM jsonb_array_elements(p_fotos) LOOP
      INSERT INTO public.anexos (entidade_tipo, entidade_id, arquivo_url, tipo, legenda, data_captura, enviado_por)
      VALUES ('chamado', v_chamado, v_foto->>'url', 'FOTO', v_foto->>'legenda',
              COALESCE((v_foto->>'data_captura')::timestamptz, now()), v_uid);
    END LOOP;
  END IF;

  UPDATE public.veiculos SET status_veiculo='EM_ORCAMENTO', updated_at=now() WHERE id = p_veiculo;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
  VALUES
    ('chamado', v_chamado, v_uid, 'criacao', 'tipo', NULL, 'ORCAMENTO'),
    ('veiculo', p_veiculo, v_uid, 'status', 'status_veiculo', v_status_atual::text, 'EM_ORCAMENTO');

  IF p_prazo_desejado IS NOT NULL THEN
    INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
    VALUES ('chamado', v_chamado, v_uid, 'prazo_desejado', 'prazo_desejado', p_prazo_desejado::text);
  END IF;

  RETURN v_chamado;
END $$;

GRANT EXECUTE ON FUNCTION public.solicitar_orcamento(uuid, text, date, jsonb) TO authenticated;
