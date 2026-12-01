
CREATE TYPE public.app_perfil AS ENUM (
  'administrador', 'comercial', 'gerente_comercial', 'diretoria',
  'manutencao', 'documentacao', 'multas_debitos', 'financeiro', 'consulta'
);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS perfil public.app_perfil NOT NULL DEFAULT 'consulta';

CREATE OR REPLACE FUNCTION public.perfil_to_area(_perfil public.app_perfil)
RETURNS public.app_area
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE _perfil
    WHEN 'administrador' THEN 'admin'::public.app_area
    WHEN 'comercial' THEN 'comercial'::public.app_area
    WHEN 'gerente_comercial' THEN 'comercial'::public.app_area
    WHEN 'diretoria' THEN 'diretoria'::public.app_area
    WHEN 'manutencao' THEN 'manutencao'::public.app_area
    WHEN 'documentacao' THEN 'documentacao'::public.app_area
    WHEN 'multas_debitos' THEN 'multas_debitos'::public.app_area
    WHEN 'financeiro' THEN 'financeiro'::public.app_area
    WHEN 'consulta' THEN 'consulta'::public.app_area
  END
$$;

CREATE OR REPLACE FUNCTION public.pode_editar_area(_area public.app_area)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND ativo = true
      AND (perfil_to_area(perfil) = _area OR perfil = 'administrador')
      AND perfil <> 'consulta'
  )
$$;

CREATE OR REPLACE FUNCTION public.is_authenticated_active()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND ativo = true)
$$;

CREATE TYPE public.status_veiculo AS ENUM (
  'CADASTRADO',
  'EM_AVALIACAO_COMERCIAL',
  'EM_AVALIACAO_MANUTENCAO',
  'PENDENTE_DOCUMENTACAO',
  'PENDENTE_MULTAS_DEBITOS',
  'EM_APROVACAO_DIRETORIA',
  'EM_NEGOCIACAO',
  'VENDIDO',
  'CANCELADO'
);

CREATE TABLE public.veiculos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  prefixo TEXT NOT NULL,
  placa TEXT,
  modelo TEXT,
  chassi TEXT,
  ano_fabricacao INT,
  ano_modelo INT,
  unidade TEXT,
  status public.status_veiculo NOT NULL DEFAULT 'CADASTRADO',
  prioridade TEXT DEFAULT 'normal',
  prazo_desejado DATE,
  responsavel_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  solicitante_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  criado_por UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  observacao_geral TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.veiculos TO authenticated;
GRANT ALL ON public.veiculos TO service_role;
ALTER TABLE public.veiculos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "veiculos_select" ON public.veiculos FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "veiculos_insert" ON public.veiculos FOR INSERT TO authenticated
  WITH CHECK (public.pode_editar_area('comercial') OR public.pode_editar_area('admin'));
CREATE POLICY "veiculos_update" ON public.veiculos FOR UPDATE TO authenticated
  USING (public.pode_editar_area('comercial') OR public.pode_editar_area('admin'))
  WITH CHECK (public.pode_editar_area('comercial') OR public.pode_editar_area('admin'));
CREATE POLICY "veiculos_delete" ON public.veiculos FOR DELETE TO authenticated
  USING (public.pode_editar_area('admin'));
CREATE INDEX idx_veiculos_status ON public.veiculos(status);
CREATE INDEX idx_veiculos_unidade ON public.veiculos(unidade);
CREATE INDEX idx_veiculos_responsavel ON public.veiculos(responsavel_id);
CREATE TRIGGER tg_veiculos_updated_at BEFORE UPDATE ON public.veiculos
  FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- veiculo_comercial
CREATE TABLE public.veiculo_comercial (
  veiculo_id UUID PRIMARY KEY REFERENCES public.veiculos(id) ON DELETE CASCADE,
  valor_esperado NUMERIC(12,2),
  valor_minimo NUMERIC(12,2),
  valor_proposta NUMERIC(12,2),
  interessado_nome TEXT,
  interessado_contato TEXT,
  observacoes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.veiculo_comercial TO authenticated;
GRANT ALL ON public.veiculo_comercial TO service_role;
ALTER TABLE public.veiculo_comercial ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vc_select" ON public.veiculo_comercial FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "vc_write" ON public.veiculo_comercial FOR ALL TO authenticated
  USING (public.pode_editar_area('comercial') OR public.pode_editar_area('admin'))
  WITH CHECK (public.pode_editar_area('comercial') OR public.pode_editar_area('admin'));
CREATE TRIGGER tg_vc_touch BEFORE UPDATE ON public.veiculo_comercial FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- veiculo_manutencao
CREATE TABLE public.veiculo_manutencao (
  veiculo_id UUID PRIMARY KEY REFERENCES public.veiculos(id) ON DELETE CASCADE,
  quilometragem NUMERIC(12,0),
  laudo_previo TEXT,
  itens_avaliados TEXT,
  custo_reparo_estimado NUMERIC(12,2),
  observacoes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.veiculo_manutencao TO authenticated;
GRANT ALL ON public.veiculo_manutencao TO service_role;
ALTER TABLE public.veiculo_manutencao ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vm_select" ON public.veiculo_manutencao FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "vm_write" ON public.veiculo_manutencao FOR ALL TO authenticated
  USING (public.pode_editar_area('manutencao') OR public.pode_editar_area('admin'))
  WITH CHECK (public.pode_editar_area('manutencao') OR public.pode_editar_area('admin'));
CREATE TRIGGER tg_vm_touch BEFORE UPDATE ON public.veiculo_manutencao FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- veiculo_documentacao
CREATE TABLE public.veiculo_documentacao (
  veiculo_id UUID PRIMARY KEY REFERENCES public.veiculos(id) ON DELETE CASCADE,
  renavam TEXT,
  crlv_ok BOOLEAN DEFAULT false,
  documentos_pendentes TEXT,
  observacoes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.veiculo_documentacao TO authenticated;
GRANT ALL ON public.veiculo_documentacao TO service_role;
ALTER TABLE public.veiculo_documentacao ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vd_select" ON public.veiculo_documentacao FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "vd_write" ON public.veiculo_documentacao FOR ALL TO authenticated
  USING (public.pode_editar_area('documentacao') OR public.pode_editar_area('admin'))
  WITH CHECK (public.pode_editar_area('documentacao') OR public.pode_editar_area('admin'));
CREATE TRIGGER tg_vd_touch BEFORE UPDATE ON public.veiculo_documentacao FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- veiculo_multas_debitos
CREATE TABLE public.veiculo_multas_debitos (
  veiculo_id UUID PRIMARY KEY REFERENCES public.veiculos(id) ON DELETE CASCADE,
  valor_multas NUMERIC(12,2) DEFAULT 0,
  valor_ipva NUMERIC(12,2) DEFAULT 0,
  valor_licenciamento NUMERIC(12,2) DEFAULT 0,
  outros_debitos NUMERIC(12,2) DEFAULT 0,
  observacoes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.veiculo_multas_debitos TO authenticated;
GRANT ALL ON public.veiculo_multas_debitos TO service_role;
ALTER TABLE public.veiculo_multas_debitos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vmd_select" ON public.veiculo_multas_debitos FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "vmd_write" ON public.veiculo_multas_debitos FOR ALL TO authenticated
  USING (public.pode_editar_area('multas_debitos') OR public.pode_editar_area('admin'))
  WITH CHECK (public.pode_editar_area('multas_debitos') OR public.pode_editar_area('admin'));
CREATE TRIGGER tg_vmd_touch BEFORE UPDATE ON public.veiculo_multas_debitos FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- veiculo_financeiro
CREATE TABLE public.veiculo_financeiro (
  veiculo_id UUID PRIMARY KEY REFERENCES public.veiculos(id) ON DELETE CASCADE,
  valor_venda NUMERIC(12,2),
  forma_pagamento TEXT,
  comissao NUMERIC(12,2),
  data_recebimento DATE,
  observacoes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.veiculo_financeiro TO authenticated;
GRANT ALL ON public.veiculo_financeiro TO service_role;
ALTER TABLE public.veiculo_financeiro ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vf_select" ON public.veiculo_financeiro FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "vf_write" ON public.veiculo_financeiro FOR ALL TO authenticated
  USING (public.pode_editar_area('financeiro') OR public.pode_editar_area('admin'))
  WITH CHECK (public.pode_editar_area('financeiro') OR public.pode_editar_area('admin'));
CREATE TRIGGER tg_vf_touch BEFORE UPDATE ON public.veiculo_financeiro FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- veiculo_diretoria
CREATE TABLE public.veiculo_diretoria (
  veiculo_id UUID PRIMARY KEY REFERENCES public.veiculos(id) ON DELETE CASCADE,
  aprovado BOOLEAN,
  parecer TEXT,
  aprovado_por UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  aprovado_em TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.veiculo_diretoria TO authenticated;
GRANT ALL ON public.veiculo_diretoria TO service_role;
ALTER TABLE public.veiculo_diretoria ENABLE ROW LEVEL SECURITY;
CREATE POLICY "vdir_select" ON public.veiculo_diretoria FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "vdir_write" ON public.veiculo_diretoria FOR ALL TO authenticated
  USING (public.pode_editar_area('diretoria') OR public.pode_editar_area('admin'))
  WITH CHECK (public.pode_editar_area('diretoria') OR public.pode_editar_area('admin'));
CREATE TRIGGER tg_vdir_touch BEFORE UPDATE ON public.veiculo_diretoria FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

-- Auditoria append-only
CREATE TABLE public.venda_eventos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id UUID NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  autor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  tipo TEXT NOT NULL,
  de_status public.status_veiculo,
  para_status public.status_veiculo,
  campo_alterado TEXT,
  valor_anterior TEXT,
  valor_novo TEXT,
  comentario TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.venda_eventos TO authenticated;
GRANT ALL ON public.venda_eventos TO service_role;
ALTER TABLE public.venda_eventos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "eventos_select" ON public.venda_eventos FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "eventos_insert" ON public.venda_eventos FOR INSERT TO authenticated
  WITH CHECK (public.is_authenticated_active() AND autor_id = auth.uid());
CREATE INDEX idx_eventos_veiculo ON public.venda_eventos(veiculo_id, created_at DESC);

-- Atualizar trigger de novo usuário
CREATE OR REPLACE FUNCTION public.handle_new_user_role()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_is_first boolean;
BEGIN
  SELECT NOT EXISTS(SELECT 1 FROM public.profiles) INTO v_is_first;

  INSERT INTO public.profiles (id, nome, area, perfil, ativo)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'nome', NEW.email),
    CASE WHEN v_is_first THEN 'admin'::public.app_area ELSE 'consulta'::public.app_area END,
    CASE WHEN v_is_first THEN 'administrador'::public.app_perfil ELSE 'consulta'::public.app_perfil END,
    true
  )
  ON CONFLICT (id) DO NOTHING;

  IF v_is_first THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'admin'::public.app_role)
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END $$;
