ALTER TABLE public.laudo_custos
  ADD COLUMN IF NOT EXISTS peca text,
  ADD COLUMN IF NOT EXISTS mao_obra numeric;