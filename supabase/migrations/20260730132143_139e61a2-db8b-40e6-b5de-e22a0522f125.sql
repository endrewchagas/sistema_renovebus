-- 1) Tabelas
CREATE TABLE IF NOT EXISTS public.chamado_transferencia_info (
  chamado_id uuid PRIMARY KEY REFERENCES public.chamados(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id),
  oportunidade_id uuid REFERENCES public.oportunidades(id),
  data_entrega date NOT NULL,
  prazo_limite date NOT NULL,
  situacao text NOT NULL DEFAULT 'EM_ACOMPANHAMENTO',
  data_transferencia date,
  evidencia_url text,
  responsavel_transferencia text,
  observacoes text,
  nps_enviado_em date,
  nps_nota int CHECK (nps_nota IS NULL OR (nps_nota BETWEEN 0 AND 10)),
  nps_comentario text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.chamado_transferencia_info TO authenticated;
GRANT ALL ON public.chamado_transferencia_info TO service_role;
ALTER TABLE public.chamado_transferencia_info ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS transferencia_info_select ON public.chamado_transferencia_info;
CREATE POLICY transferencia_info_select ON public.chamado_transferencia_info
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
DROP POLICY IF EXISTS transferencia_info_write ON public.chamado_transferencia_info;
CREATE POLICY transferencia_info_write ON public.chamado_transferencia_info
  FOR ALL TO authenticated
  USING (public.pode_editar_area('comercial'::app_area))
  WITH CHECK (public.pode_editar_area('comercial'::app_area));

DROP TRIGGER IF EXISTS touch_transferencia_info ON public.chamado_transferencia_info;
CREATE TRIGGER touch_transferencia_info BEFORE UPDATE ON public.chamado_transferencia_info
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

CREATE TABLE IF NOT EXISTS public.transferencia_alertas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chamado_id uuid NOT NULL REFERENCES public.chamados(id) ON DELETE CASCADE,
  marco text NOT NULL,
  data_prevista date NOT NULL,
  enviado_em timestamptz,
  destinatarios text,
  UNIQUE (chamado_id, marco)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.transferencia_alertas TO authenticated;
GRANT ALL ON public.transferencia_alertas TO service_role;
ALTER TABLE public.transferencia_alertas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS transferencia_alertas_select ON public.transferencia_alertas;
CREATE POLICY transferencia_alertas_select ON public.transferencia_alertas
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
DROP POLICY IF EXISTS transferencia_alertas_write ON public.transferencia_alertas;
CREATE POLICY transferencia_alertas_write ON public.transferencia_alertas
  FOR ALL TO authenticated
  USING (public.pode_editar_area('comercial'::app_area))
  WITH CHECK (public.pode_editar_area('comercial'::app_area));

-- 2) Perfis e SLA da etapa 10
CREATE OR REPLACE FUNCTION public.chamado_tipo_perfis(_tipo chamado_tipo)
RETURNS app_perfil[]
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public'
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
    WHEN 'ENTREGA_POSVENDA' THEN ARRAY['comercial','gerente_comercial']::app_perfil[]
  END
$function$;

INSERT INTO public.config_sla (tipo_chamado, prazo_horas)
VALUES ('ENTREGA_POSVENDA'::chamado_tipo, 720)
ON CONFLICT (tipo_chamado) DO NOTHING;

-- 3) Abertura automática da etapa 10
CREATE OR REPLACE FUNCTION public.abrir_transferencia_pos_entrega(p_veiculo uuid, p_data date DEFAULT current_date)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_existente uuid; v_chamado uuid; v_codigo text; v_horas int;
  v_oport uuid; v_comprador text; v_prazo date;
BEGIN
  SELECT id INTO v_existente FROM public.chamados
   WHERE veiculo_id = p_veiculo AND tipo = 'ENTREGA_POSVENDA'
     AND status <> 'CANCELADO' LIMIT 1;
  IF v_existente IS NOT NULL THEN RETURN v_existente; END IF;

  v_oport := public.oportunidade_do_veiculo(p_veiculo);
  SELECT cliente_nome INTO v_comprador FROM public.oportunidades WHERE id = v_oport;
  v_prazo := p_data + 30;

  SELECT prazo_horas INTO v_horas FROM public.config_sla WHERE tipo_chamado = 'ENTREGA_POSVENDA';
  v_codigo := public.proximo_codigo('CH');

  INSERT INTO public.chamados (codigo, veiculo_id, oportunidade_id, escopo, tipo, solicitante_id, status, aberto_em, prazo_sla, observacoes)
  VALUES (v_codigo, p_veiculo, v_oport, 'VEICULO'::chamado_escopo, 'ENTREGA_POSVENDA'::chamado_tipo,
          auth.uid(), 'ABERTO', now(),
          CASE WHEN v_horas IS NOT NULL THEN now() + make_interval(hours => v_horas) END,
          'Acompanhamento da transferência de propriedade — prazo legal de 30 dias.')
  RETURNING id INTO v_chamado;

  INSERT INTO public.chamado_transferencia_info
    (chamado_id, veiculo_id, oportunidade_id, data_entrega, prazo_limite, responsavel_transferencia)
  VALUES (v_chamado, p_veiculo, v_oport, p_data, v_prazo, v_comprador)
  ON CONFLICT DO NOTHING;

  INSERT INTO public.transferencia_alertas (chamado_id, marco, data_prevista, destinatarios)
  VALUES
    (v_chamado, 'D-15', v_prazo - 15, 'Comercial, Gerência comercial'),
    (v_chamado, 'D-5',  v_prazo - 5,  'Comercial, Gerência comercial'),
    (v_chamado, 'D+1',  v_prazo + 1,  'Gerência comercial, Diretoria'),
    (v_chamado, 'D+30', v_prazo + 30, 'Gerência comercial, Diretoria')
  ON CONFLICT DO NOTHING;

  PERFORM public.notificar_perfis(
    ARRAY['comercial','gerente_comercial']::app_perfil[],
    'transferencia_aberta',
    'Transferência de propriedade em acompanhamento',
    'Prazo legal até ' || to_char(v_prazo, 'DD/MM/YYYY') || '.',
    'chamado', v_chamado, '/chamados/' || v_chamado, NULL);

  PERFORM public.auditar('chamado', v_chamado, 'transferencia_aberta', 'prazo_limite', NULL, v_prazo::text);
  RETURN v_chamado;
END $function$;

REVOKE EXECUTE ON FUNCTION public.abrir_transferencia_pos_entrega(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.abrir_transferencia_pos_entrega(uuid, date) TO authenticated, service_role;

-- Gatilho: entrega concluída do veículo abre a etapa 10 sozinha
CREATE OR REPLACE FUNCTION public.tg_veiculo_entregue_posvenda()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.status_veiculo = 'ENTREGUE' AND COALESCE(OLD.status_veiculo::text,'') <> 'ENTREGUE' THEN
    PERFORM public.abrir_transferencia_pos_entrega(NEW.id, current_date);
  END IF;
  RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS veiculo_entregue_posvenda ON public.veiculos;
CREATE TRIGGER veiculo_entregue_posvenda AFTER UPDATE OF status_veiculo ON public.veiculos
  FOR EACH ROW EXECUTE FUNCTION public.tg_veiculo_entregue_posvenda();

-- 4) Régua de alertas
CREATE OR REPLACE FUNCTION public.processar_alertas_transferencia()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  r record; v_total int := 0; v_veic text; v_restantes int;
BEGIN
  FOR r IN
    SELECT a.id, a.chamado_id, a.marco, a.data_prevista,
           i.prazo_limite, i.situacao, i.responsavel_transferencia, i.veiculo_id
      FROM public.transferencia_alertas a
      JOIN public.chamado_transferencia_info i ON i.chamado_id = a.chamado_id
     WHERE a.enviado_em IS NULL
       AND a.data_prevista <= current_date
       AND i.situacao <> 'TRANSFERIDO'
  LOOP
    SELECT COALESCE(NULLIF(prefixo_frota,''), prefixo, '') || COALESCE(' · ' || placa, '')
      INTO v_veic FROM public.veiculos WHERE id = r.veiculo_id;
    v_restantes := r.prazo_limite - current_date;

    IF r.marco IN ('D-15','D-5') THEN
      PERFORM public.notificar_perfis(
        ARRAY['comercial','gerente_comercial']::app_perfil[],
        'transferencia_prazo',
        'Transferência pendente — ' || v_restantes || ' dia(s) restante(s)',
        'Veículo ' || COALESCE(v_veic,'—') || ' · comprador ' || COALESCE(r.responsavel_transferencia,'—')
          || '. Prazo legal até ' || to_char(r.prazo_limite,'DD/MM/YYYY') || '.',
        'chamado', r.chamado_id, '/chamados/' || r.chamado_id, NULL);

    ELSIF r.marco = 'D+1' THEN
      UPDATE public.chamado_transferencia_info
         SET situacao = 'EM_ATRASO' WHERE chamado_id = r.chamado_id AND situacao <> 'TRATATIVA_JURIDICA';
      PERFORM public.notificar_perfis(
        ARRAY['gerente_comercial','diretoria']::app_perfil[],
        'transferencia_atraso',
        'Transferência em atraso',
        'Veículo ' || COALESCE(v_veic,'—') || ' · comprador ' || COALESCE(r.responsavel_transferencia,'—')
          || '. Prazo venceu em ' || to_char(r.prazo_limite,'DD/MM/YYYY') || '.',
        'chamado', r.chamado_id, '/chamados/' || r.chamado_id, NULL);
      PERFORM public.auditar('chamado', r.chamado_id, 'transferencia_atraso', 'situacao', 'EM_ACOMPANHAMENTO', 'EM_ATRASO');

    ELSIF r.marco = 'D+30' THEN
      UPDATE public.chamado_transferencia_info
         SET situacao = 'TRATATIVA_JURIDICA' WHERE chamado_id = r.chamado_id;
      PERFORM public.notificar_perfis(
        ARRAY['gerente_comercial','diretoria','administrador']::app_perfil[],
        'transferencia_juridico',
        'Pendência jurídica de transferência',
        'Veículo ' || COALESCE(v_veic,'—') || ' · comprador ' || COALESCE(r.responsavel_transferencia,'—')
          || '. Mais de 30 dias após o prazo legal.',
        'chamado', r.chamado_id, '/chamados/' || r.chamado_id, NULL);
      PERFORM public.auditar('chamado', r.chamado_id, 'transferencia_juridico', 'situacao', 'EM_ATRASO', 'TRATATIVA_JURIDICA');
      PERFORM public.auditar('veiculo', r.veiculo_id, 'transferencia_juridico', 'historico',
        'entrega em ' || to_char((SELECT data_entrega FROM public.chamado_transferencia_info WHERE chamado_id = r.chamado_id),'DD/MM/YYYY'),
        'pendência jurídica aberta em ' || to_char(current_date,'DD/MM/YYYY'));
    END IF;

    UPDATE public.transferencia_alertas SET enviado_em = now() WHERE id = r.id;
    v_total := v_total + 1;
  END LOOP;
  RETURN v_total;
END $function$;

REVOKE EXECUTE ON FUNCTION public.processar_alertas_transferencia() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.processar_alertas_transferencia() TO authenticated, service_role;

-- 5) Conclusão da transferência
CREATE OR REPLACE FUNCTION public.concluir_transferencia(p_chamado uuid, p_data date, p_evidencia text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid(); v_perfil app_perfil; v_info record;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('comercial','gerente_comercial','administrador') THEN
    RAISE EXCEPTION 'Apenas o Comercial pode concluir a transferência.';
  END IF;

  SELECT * INTO v_info FROM public.chamado_transferencia_info WHERE chamado_id = p_chamado;
  IF v_info IS NULL THEN RAISE EXCEPTION 'Chamado de transferência não encontrado.'; END IF;
  IF p_data IS NULL THEN RAISE EXCEPTION 'Informe a data da transferência.'; END IF;
  IF COALESCE(NULLIF(TRIM(COALESCE(p_evidencia, v_info.evidencia_url, '')), ''), '') = '' THEN
    RAISE EXCEPTION 'Anexe a consulta do DETRAN ou o comprovante de transferência.';
  END IF;

  UPDATE public.chamado_transferencia_info
     SET situacao = 'TRANSFERIDO',
         data_transferencia = p_data,
         evidencia_url = COALESCE(NULLIF(TRIM(COALESCE(p_evidencia,'')),''), evidencia_url),
         nps_enviado_em = COALESCE(nps_enviado_em, current_date)
   WHERE chamado_id = p_chamado;

  UPDATE public.chamados
     SET status = 'CONCLUIDO', concluido_em = now(), responsavel_id = COALESCE(responsavel_id, v_uid)
   WHERE id = p_chamado;

  PERFORM public.auditar('chamado', p_chamado, 'transferencia_concluida', 'situacao',
                         v_info.situacao, 'TRANSFERIDO');
  PERFORM public.auditar('veiculo', v_info.veiculo_id, 'transferencia_concluida', 'data_transferencia',
                         NULL, to_char(p_data,'DD/MM/YYYY'));
  PERFORM public.auditar('chamado', p_chamado, 'nps_enviado', 'nps_enviado_em', NULL, to_char(current_date,'DD/MM/YYYY'));
END $function$;

REVOKE EXECUTE ON FUNCTION public.concluir_transferencia(uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.concluir_transferencia(uuid, date, text) TO authenticated, service_role;