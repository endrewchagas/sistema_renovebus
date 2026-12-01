-- Fecha o UPDATE amplo em public.veiculos: campos de preço/desconto/status
-- passam a ser exclusivos das funções SECURITY DEFINER.
REVOKE UPDATE ON public.veiculos FROM authenticated;

-- Colunas descritivas realmente editadas pela interface / importação.
GRANT UPDATE (
  prefixo,
  prefixo_frota,
  placa,
  renavam,
  marca,
  modelo,
  modelo_chassi,
  modelo_carroceria,
  marca_carroceria,
  config_eixos,
  acessorios,
  capacidade,
  operacao,
  tipo,
  empresa,
  ano_fabricacao,
  ano_modelo,
  quilometragem,
  unidade,
  filial,
  regional,
  uf,
  prioridade,
  prazo_desejado,
  observacao_geral,
  observ_veiculo,
  responsavel_id,
  solicitante_id,
  ata_validacao,
  updated_at
) ON public.veiculos TO authenticated;

-- Funções internas e rotinas administrativas continuam com acesso total.
GRANT ALL ON public.veiculos TO service_role;