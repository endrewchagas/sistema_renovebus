-- Remove a permissão ampla de SELECT (que ainda cobria as colunas financeiras)
REVOKE SELECT ON TABLE public.veiculos FROM authenticated;

-- Reafirma o SELECT apenas nas colunas não financeiras
GRANT SELECT (
  id, prefixo, placa, modelo, ano_fabricacao, ano_modelo, unidade, status, prioridade,
  prazo_desejado, responsavel_id, solicitante_id, criado_por, observacao_geral,
  created_at, updated_at, prefixo_frota, renavam, marca, quilometragem, filial,
  status_veiculo, observ_veiculo, modelo_chassi, config_eixos, marca_carroceria,
  modelo_carroceria, acessorios, capacidade, operacao, tipo, empresa, ata_validacao,
  sugerido_para_venda, pagamento_via, demonstracao, regional, uf, preco_orcamento_id
) ON public.veiculos TO authenticated;

-- Visitantes não autenticados não têm nada a fazer nesta tabela
REVOKE ALL ON TABLE public.veiculos FROM anon;