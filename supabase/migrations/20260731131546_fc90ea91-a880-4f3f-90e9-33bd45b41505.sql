ALTER TABLE public.oportunidades
  ADD COLUMN IF NOT EXISTS cliente_id uuid REFERENCES public.clientes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_oportunidades_cliente ON public.oportunidades(cliente_id);
CREATE INDEX IF NOT EXISTS idx_oportunidades_responsavel ON public.oportunidades(responsavel_comercial_id);

CREATE OR REPLACE FUNCTION public.garantir_oportunidade(p_veiculo uuid, p_cliente uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_oport uuid;
  v_codigo text;
  v_nome text; v_doc text; v_tipo tipo_cliente;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode criar oportunidades.';
  END IF;
  IF p_veiculo IS NULL THEN RAISE EXCEPTION 'Informe o veículo.'; END IF;
  IF p_cliente IS NULL THEN RAISE EXCEPTION 'Informe o cliente da venda.'; END IF;

  SELECT nome, documento, tipo_cliente INTO v_nome, v_doc, v_tipo
    FROM public.clientes WHERE id = p_cliente;
  IF v_nome IS NULL THEN RAISE EXCEPTION 'Cliente não encontrado.'; END IF;

  v_oport := public.oportunidade_do_veiculo(p_veiculo);
  IF v_oport IS NOT NULL THEN
    UPDATE public.oportunidades
       SET cliente_id = COALESCE(cliente_id, p_cliente)
     WHERE id = v_oport;
    RETURN v_oport;
  END IF;

  v_codigo := public.proximo_codigo('OP');

  INSERT INTO public.oportunidades (codigo, cliente_id, cliente_nome, cliente_documento, tipo_cliente,
    responsavel_comercial_id, status_oportunidade, criado_por)
  VALUES (v_codigo, p_cliente, v_nome, v_doc, COALESCE(v_tipo,'PJ'::tipo_cliente),
    v_uid, 'ABERTA', v_uid)
  RETURNING id INTO v_oport;

  INSERT INTO public.oportunidade_veiculos (oportunidade_id, veiculo_id)
  VALUES (v_oport, p_veiculo)
  ON CONFLICT (oportunidade_id, veiculo_id) DO NOTHING;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('oportunidade', v_oport, v_uid, 'oportunidade_criada', 'codigo', v_codigo),
         ('veiculo', p_veiculo, v_uid, 'veiculo_incluido', 'oportunidade', v_codigo);

  RETURN v_oport;
END $$;

REVOKE ALL ON FUNCTION public.garantir_oportunidade(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.garantir_oportunidade(uuid, uuid) TO authenticated;