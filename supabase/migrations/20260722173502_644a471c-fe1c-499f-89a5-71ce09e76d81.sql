
-- Laudos
CREATE TABLE public.laudos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  numero_lti TEXT,
  prefixo TEXT,
  data_vistoria DATE,
  modelo_chassi TEXT,
  placa TEXT,
  quilometragem TEXT,
  inspetor TEXT,
  cliente TEXT,
  parecer TEXT,
  status TEXT NOT NULL DEFAULT 'rascunho',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.laudos TO authenticated;
GRANT ALL ON public.laudos TO service_role;
ALTER TABLE public.laudos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own laudos" ON public.laudos FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Itens de inspeção (8 itens fixos por laudo, criados pela app)
CREATE TABLE public.laudo_itens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  laudo_id UUID NOT NULL REFERENCES public.laudos(id) ON DELETE CASCADE,
  codigo TEXT NOT NULL,
  titulo TEXT NOT NULL,
  descricao TEXT,
  estado TEXT NOT NULL DEFAULT 'BOM ESTADO',
  observacao TEXT,
  ordem INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON public.laudo_itens(laudo_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.laudo_itens TO authenticated;
GRANT ALL ON public.laudo_itens TO service_role;
ALTER TABLE public.laudo_itens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own itens" ON public.laudo_itens FOR ALL
  USING (EXISTS (SELECT 1 FROM public.laudos l WHERE l.id = laudo_id AND l.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.laudos l WHERE l.id = laudo_id AND l.user_id = auth.uid()));

-- Fotos (associadas ao laudo, opcionalmente vinculadas a um item)
CREATE TABLE public.laudo_fotos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  laudo_id UUID NOT NULL REFERENCES public.laudos(id) ON DELETE CASCADE,
  item_id UUID REFERENCES public.laudo_itens(id) ON DELETE SET NULL,
  storage_path TEXT NOT NULL,
  legenda TEXT,
  ordem INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON public.laudo_fotos(laudo_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.laudo_fotos TO authenticated;
GRANT ALL ON public.laudo_fotos TO service_role;
ALTER TABLE public.laudo_fotos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own fotos" ON public.laudo_fotos FOR ALL
  USING (EXISTS (SELECT 1 FROM public.laudos l WHERE l.id = laudo_id AND l.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.laudos l WHERE l.id = laudo_id AND l.user_id = auth.uid()));

-- Custos identificados
CREATE TABLE public.laudo_custos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  laudo_id UUID NOT NULL REFERENCES public.laudos(id) ON DELETE CASCADE,
  item_codigo TEXT,
  localizacao TEXT,
  ocorrencia TEXT,
  severidade TEXT,
  servico TEXT,
  custo NUMERIC(12,2),
  ordem INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON public.laudo_custos(laudo_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.laudo_custos TO authenticated;
GRANT ALL ON public.laudo_custos TO service_role;
ALTER TABLE public.laudo_custos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own custos" ON public.laudo_custos FOR ALL
  USING (EXISTS (SELECT 1 FROM public.laudos l WHERE l.id = laudo_id AND l.user_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.laudos l WHERE l.id = laudo_id AND l.user_id = auth.uid()));

-- updated_at
CREATE OR REPLACE FUNCTION public.tg_touch_updated_at() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
CREATE TRIGGER laudos_touch BEFORE UPDATE ON public.laudos
FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Storage policies for laudo-fotos bucket (bucket created via tool)
CREATE POLICY "read own laudo photos" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'laudo-fotos' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "insert own laudo photos" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'laudo-fotos' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "update own laudo photos" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'laudo-fotos' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "delete own laudo photos" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'laudo-fotos' AND (storage.foldername(name))[1] = auth.uid()::text);
