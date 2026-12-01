-- Rotina interna que devolve os valores financeiros do veículo, mascarados conforme o perfil.
CREATE OR REPLACE FUNCTION public.veiculo_valores(_veiculo uuid)
RETURNS TABLE (
  preco_ata numeric,
  custo_preparacao_orcado numeric,
  custo_preparacao_realizado numeric,
  preco_sugerido_venda numeric,
  deposito_em_conta numeric,
  valor_a_receber numeric,
  valor_de_venda numeric,
  desconto_pct numeric,
  custo_comercial_orcado numeric,
  custo_manutencao_orcado numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    CASE WHEN public.pode_ver_dado_comercial() THEN v.preco_ata END,
    CASE WHEN public.pode_ver_dado_comercial() THEN v.custo_preparacao_orcado END,
    CASE WHEN public.pode_ver_dado_comercial() THEN v.custo_preparacao_realizado END,
    CASE WHEN public.pode_ver_dado_comercial() THEN v.preco_sugerido_venda END,
    CASE WHEN public.pode_ver_dado_comercial() THEN v.deposito_em_conta END,
    CASE WHEN public.pode_ver_dado_comercial() THEN v.valor_a_receber END,
    CASE WHEN public.pode_ver_dado_comercial() THEN v.valor_de_venda END,
    CASE WHEN public.pode_ver_dado_comercial() THEN v.desconto_pct END,
    CASE WHEN public.pode_ver_dado_comercial() THEN v.custo_comercial_orcado END,
    CASE WHEN public.pode_ver_dado_comercial() THEN v.custo_manutencao_orcado END
  FROM public.veiculos v
  WHERE v.id = _veiculo AND public.is_authenticated_active();
$$;

REVOKE ALL ON FUNCTION public.veiculo_valores(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.veiculo_valores(uuid) TO authenticated, service_role;

-- A view volta a respeitar as permissões de quem consulta (security_invoker),
-- mantendo o mascaramento pela rotina acima.
CREATE OR REPLACE VIEW public.veiculos_seg
WITH (security_invoker = true) AS
SELECT
  v.id,
  v.prefixo,
  v.placa,
  v.modelo,
  v.ano_fabricacao,
  v.ano_modelo,
  v.unidade,
  v.status,
  v.prioridade,
  v.prazo_desejado,
  v.responsavel_id,
  v.solicitante_id,
  v.criado_por,
  v.observacao_geral,
  v.created_at,
  v.updated_at,
  v.prefixo_frota,
  v.renavam,
  v.marca,
  v.quilometragem,
  v.filial,
  v.status_veiculo,
  f.preco_ata,
  f.custo_preparacao_orcado,
  f.custo_preparacao_realizado,
  f.preco_sugerido_venda,
  v.observ_veiculo,
  v.modelo_chassi,
  v.config_eixos,
  v.marca_carroceria,
  v.modelo_carroceria,
  v.acessorios,
  v.capacidade,
  v.operacao,
  v.tipo,
  v.empresa,
  v.ata_validacao,
  v.sugerido_para_venda,
  f.deposito_em_conta,
  f.valor_a_receber,
  f.valor_de_venda,
  f.desconto_pct,
  v.pagamento_via,
  f.custo_comercial_orcado,
  f.custo_manutencao_orcado,
  v.demonstracao,
  v.regional,
  v.uf,
  v.preco_orcamento_id
FROM public.veiculos v
LEFT JOIN LATERAL public.veiculo_valores(v.id) f ON true;

GRANT SELECT ON public.veiculos_seg TO authenticated;
GRANT ALL ON public.veiculos_seg TO service_role;
