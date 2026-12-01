-- 1) Visão segura de veículos com mascaramento dos campos financeiros
CREATE OR REPLACE VIEW public.veiculos_seg
WITH (security_invoker = false)
AS
SELECT
  v.id, v.prefixo, v.placa, v.modelo, v.ano_fabricacao, v.ano_modelo, v.unidade,
  v.status, v.prioridade, v.prazo_desejado, v.responsavel_id, v.solicitante_id,
  v.criado_por, v.observacao_geral, v.created_at, v.updated_at, v.prefixo_frota,
  v.renavam, v.marca, v.quilometragem, v.filial, v.status_veiculo,
  CASE WHEN public.pode_ver_dado_comercial() THEN v.preco_ata END AS preco_ata,
  CASE WHEN public.pode_ver_dado_comercial() THEN v.custo_preparacao_orcado END AS custo_preparacao_orcado,
  CASE WHEN public.pode_ver_dado_comercial() THEN v.custo_preparacao_realizado END AS custo_preparacao_realizado,
  CASE WHEN public.pode_ver_dado_comercial() THEN v.preco_sugerido_venda END AS preco_sugerido_venda,
  v.observ_veiculo, v.modelo_chassi, v.config_eixos, v.marca_carroceria,
  v.modelo_carroceria, v.acessorios, v.capacidade, v.operacao, v.tipo, v.empresa,
  v.ata_validacao, v.sugerido_para_venda,
  CASE WHEN public.pode_ver_dado_comercial() THEN v.deposito_em_conta END AS deposito_em_conta,
  CASE WHEN public.pode_ver_dado_comercial() THEN v.valor_a_receber END AS valor_a_receber,
  CASE WHEN public.pode_ver_dado_comercial() THEN v.valor_de_venda END AS valor_de_venda,
  CASE WHEN public.pode_ver_dado_comercial() THEN v.desconto_pct END AS desconto_pct,
  v.pagamento_via,
  CASE WHEN public.pode_ver_dado_comercial() THEN v.custo_comercial_orcado END AS custo_comercial_orcado,
  CASE WHEN public.pode_ver_dado_comercial() THEN v.custo_manutencao_orcado END AS custo_manutencao_orcado,
  v.demonstracao, v.regional, v.uf, v.preco_orcamento_id
FROM public.veiculos v
WHERE public.is_authenticated_active();

REVOKE ALL ON public.veiculos_seg FROM anon;
GRANT SELECT ON public.veiculos_seg TO authenticated;
GRANT ALL ON public.veiculos_seg TO service_role;

-- 2) Bloqueia a leitura direta das colunas financeiras na tabela base
REVOKE SELECT (
  preco_ata, custo_preparacao_orcado, custo_preparacao_realizado, preco_sugerido_venda,
  deposito_em_conta, valor_a_receber, valor_de_venda, desconto_pct,
  custo_comercial_orcado, custo_manutencao_orcado
) ON public.veiculos FROM authenticated;

REVOKE SELECT ON public.veiculos FROM anon;

-- Garante que as demais colunas seguem legíveis para usuários autenticados
GRANT SELECT (
  id, prefixo, placa, modelo, ano_fabricacao, ano_modelo, unidade, status, prioridade,
  prazo_desejado, responsavel_id, solicitante_id, criado_por, observacao_geral,
  created_at, updated_at, prefixo_frota, renavam, marca, quilometragem, filial,
  status_veiculo, observ_veiculo, modelo_chassi, config_eixos, marca_carroceria,
  modelo_carroceria, acessorios, capacidade, operacao, tipo, empresa, ata_validacao,
  sugerido_para_venda, pagamento_via, demonstracao, regional, uf, preco_orcamento_id
) ON public.veiculos TO authenticated;

GRANT ALL ON public.veiculos TO service_role;