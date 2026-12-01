
ALTER TABLE public.veiculos
  ADD COLUMN IF NOT EXISTS observ_veiculo text,
  ADD COLUMN IF NOT EXISTS modelo_chassi text,
  ADD COLUMN IF NOT EXISTS config_eixos text,
  ADD COLUMN IF NOT EXISTS marca_carroceria text,
  ADD COLUMN IF NOT EXISTS modelo_carroceria text,
  ADD COLUMN IF NOT EXISTS acessorios text,
  ADD COLUMN IF NOT EXISTS capacidade integer,
  ADD COLUMN IF NOT EXISTS operacao text,
  ADD COLUMN IF NOT EXISTS tipo text,
  ADD COLUMN IF NOT EXISTS empresa text,
  ADD COLUMN IF NOT EXISTS ata_validacao integer,
  ADD COLUMN IF NOT EXISTS sugerido_para_venda numeric,
  ADD COLUMN IF NOT EXISTS deposito_em_conta numeric,
  ADD COLUMN IF NOT EXISTS valor_a_receber numeric,
  ADD COLUMN IF NOT EXISTS valor_de_venda numeric,
  ADD COLUMN IF NOT EXISTS desconto_pct numeric,
  ADD COLUMN IF NOT EXISTS pagamento_via text;
