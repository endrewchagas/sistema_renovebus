CREATE TABLE IF NOT EXISTS public.chamado_embarcados_info (
  chamado_id uuid PRIMARY KEY REFERENCES public.chamados(id) ON DELETE CASCADE,
  data_retirada date,
  responsavel_tecnico_id uuid REFERENCES public.profiles(id),
  sem_equipamento_embarcado boolean NOT NULL DEFAULT false,
  justificativa_sem_equipamento text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.embarcado_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chamado_id uuid NOT NULL REFERENCES public.chamado_embarcados_info(chamado_id) ON DELETE CASCADE,
  tipo_equipamento_id uuid REFERENCES public.tipos_equipamento_embarcado(id),
  retirado boolean NOT NULL DEFAULT false,
  identificacao text,
  destino destino_embarcado,
  justificativa_nao_retirado text,
  observacao text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.embarcado_item_anexos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  embarcado_item_id uuid NOT NULL REFERENCES public.embarcado_itens(id) ON DELETE CASCADE,
  anexo_id uuid NOT NULL REFERENCES public.anexos(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (embarcado_item_id, anexo_id)
);

CREATE INDEX IF NOT EXISTS idx_embarcado_itens_chamado ON public.embarcado_itens(chamado_id);
CREATE INDEX IF NOT EXISTS idx_embarcado_item_anexos_item ON public.embarcado_item_anexos(embarcado_item_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.chamado_embarcados_info TO authenticated;
GRANT ALL ON public.chamado_embarcados_info TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.embarcado_itens TO authenticated;
GRANT ALL ON public.embarcado_itens TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.embarcado_item_anexos TO authenticated;
GRANT ALL ON public.embarcado_item_anexos TO service_role;

ALTER TABLE public.chamado_embarcados_info ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.embarcado_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.embarcado_item_anexos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "embarcados info leitura ativa" ON public.chamado_embarcados_info;
CREATE POLICY "embarcados info leitura ativa" ON public.chamado_embarcados_info
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
DROP POLICY IF EXISTS "embarcados info escreve manutencao" ON public.chamado_embarcados_info;
CREATE POLICY "embarcados info escreve manutencao" ON public.chamado_embarcados_info
  FOR ALL TO authenticated
  USING (public.tem_perfil(ARRAY['manutencao','administrador']::app_perfil[]))
  WITH CHECK (public.tem_perfil(ARRAY['manutencao','administrador']::app_perfil[]));

DROP POLICY IF EXISTS "embarcados itens leitura ativa" ON public.embarcado_itens;
CREATE POLICY "embarcados itens leitura ativa" ON public.embarcado_itens
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
DROP POLICY IF EXISTS "embarcados itens escreve manutencao" ON public.embarcado_itens;
CREATE POLICY "embarcados itens escreve manutencao" ON public.embarcado_itens
  FOR ALL TO authenticated
  USING (public.tem_perfil(ARRAY['manutencao','administrador']::app_perfil[]))
  WITH CHECK (public.tem_perfil(ARRAY['manutencao','administrador']::app_perfil[]));

DROP POLICY IF EXISTS "embarcados anexos leitura ativa" ON public.embarcado_item_anexos;
CREATE POLICY "embarcados anexos leitura ativa" ON public.embarcado_item_anexos
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
DROP POLICY IF EXISTS "embarcados anexos escreve manutencao" ON public.embarcado_item_anexos;
CREATE POLICY "embarcados anexos escreve manutencao" ON public.embarcado_item_anexos
  FOR ALL TO authenticated
  USING (public.tem_perfil(ARRAY['manutencao','administrador']::app_perfil[]))
  WITH CHECK (public.tem_perfil(ARRAY['manutencao','administrador']::app_perfil[]));

DROP TRIGGER IF EXISTS chamado_embarcados_info_touch ON public.chamado_embarcados_info;
CREATE TRIGGER chamado_embarcados_info_touch BEFORE UPDATE ON public.chamado_embarcados_info
FOR EACH ROW EXECUTE FUNCTION public.tg_touch_atualizado_em();

DROP TRIGGER IF EXISTS embarcado_itens_touch ON public.embarcado_itens;
CREATE TRIGGER embarcado_itens_touch BEFORE UPDATE ON public.embarcado_itens
FOR EACH ROW EXECUTE FUNCTION public.tg_touch_atualizado_em();