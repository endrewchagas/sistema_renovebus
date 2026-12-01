CREATE OR REPLACE FUNCTION public.tg_abre_retirada_embarcados()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_chamado uuid;
  v_codigo text;
BEGIN
  IF NEW.tipo <> 'ORCAMENTO'::chamado_tipo THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.chamados c
    WHERE c.tipo = 'RETIRADA_EMBARCADOS'::chamado_tipo
      AND c.veiculo_id = NEW.veiculo_id
      AND c.status <> 'CANCELADO'::chamado_status
      AND c.oportunidade_id IS NOT DISTINCT FROM NEW.oportunidade_id
  ) THEN
    RETURN NEW;
  END IF;

  v_codigo := public.proximo_codigo('CH');

  BEGIN
    INSERT INTO public.chamados (
      codigo, veiculo_id, oportunidade_id, tipo, escopo, solicitante_id, status, observacoes
    ) VALUES (
      v_codigo, NEW.veiculo_id, NEW.oportunidade_id, 'RETIRADA_EMBARCADOS'::chamado_tipo,
      'VEICULO'::chamado_escopo, NEW.solicitante_id, 'ABERTO'::chamado_status,
      'Aberto automaticamente junto com a solicitação de orçamento.'
    )
    RETURNING id INTO v_chamado;
  EXCEPTION WHEN unique_violation THEN
    RETURN NEW;
  END;

  INSERT INTO public.chamado_embarcados_info (chamado_id)
  VALUES (v_chamado)
  ON CONFLICT (chamado_id) DO NOTHING;

  INSERT INTO public.embarcado_itens (chamado_id, tipo_equipamento_id, retirado)
  SELECT v_chamado, t.id, false
  FROM public.tipos_equipamento_embarcado t
  WHERE t.ativo
  ORDER BY t.ordem, t.nome;

  PERFORM public.notificar_perfis(
    ARRAY['manutencao']::app_perfil[],
    'CHAMADO_ABERTO',
    'Retirada de embarcados aberta',
    'Chamado ' || v_codigo || ' aberto automaticamente junto com a solicitação de orçamento.',
    'chamado',
    v_chamado,
    '/chamados/' || v_chamado::text,
    NULL
  );

  PERFORM public.auditar('chamado', v_chamado, 'ABERTURA_AUTOMATICA', 'tipo', NULL, 'RETIRADA_EMBARCADOS');

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS chamados_abre_retirada_embarcados ON public.chamados;
CREATE TRIGGER chamados_abre_retirada_embarcados
AFTER INSERT ON public.chamados
FOR EACH ROW
WHEN (NEW.tipo = 'ORCAMENTO'::chamado_tipo)
EXECUTE FUNCTION public.tg_abre_retirada_embarcados();

REVOKE EXECUTE ON FUNCTION public.tg_abre_retirada_embarcados() FROM authenticated, anon;