INSERT INTO public.config_sla (tipo_chamado, prazo_horas)
SELECT 'RETIRADA_EMBARCADOS'::public.chamado_tipo, 72
WHERE NOT EXISTS (SELECT 1 FROM public.config_sla WHERE tipo_chamado = 'RETIRADA_EMBARCADOS'::public.chamado_tipo);

INSERT INTO public.config_sla (tipo_chamado, prazo_horas)
SELECT 'ORCAMENTO_REVISAO'::public.chamado_tipo, 48
WHERE NOT EXISTS (SELECT 1 FROM public.config_sla WHERE tipo_chamado = 'ORCAMENTO_REVISAO'::public.chamado_tipo);

CREATE OR REPLACE FUNCTION public.chamado_tipo_perfis(_tipo chamado_tipo)
 RETURNS app_perfil[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  SELECT CASE _tipo
    WHEN 'ORCAMENTO' THEN ARRAY['manutencao']::app_perfil[]
    WHEN 'ORCAMENTO_REVISAO' THEN ARRAY['manutencao','administrador']::app_perfil[]
    WHEN 'RETIRADA_EMBARCADOS' THEN ARRAY['manutencao','administrador']::app_perfil[]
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