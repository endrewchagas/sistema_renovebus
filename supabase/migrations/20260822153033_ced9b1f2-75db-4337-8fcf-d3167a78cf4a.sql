-- 1) Garantir unicidade por tipo de chamado (idempotente)
CREATE UNIQUE INDEX IF NOT EXISTS config_sla_tipo_chamado_key
  ON public.config_sla (tipo_chamado);

-- 2) Data da última alteração por tipo
ALTER TABLE public.config_sla
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DROP TRIGGER IF EXISTS tg_config_sla_updated_at ON public.config_sla;
CREATE TRIGGER tg_config_sla_updated_at
  BEFORE UPDATE ON public.config_sla
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- 3) Prazos PROVISÓRIOS (a revisar com as áreas); não sobrescreve o que já existe
INSERT INTO public.config_sla (tipo_chamado, prazo_horas) VALUES
  ('CONTRATO'::chamado_tipo, 72),
  ('NOTA_FISCAL'::chamado_tipo, 24),
  ('ENTREGA'::chamado_tipo, 48)
ON CONFLICT (tipo_chamado) DO NOTHING;