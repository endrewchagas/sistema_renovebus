-- ENUMS
CREATE TYPE public.cliente_etapa AS ENUM ('NOVO','EM_CONTATO','PROPOSTA_ENVIADA','NEGOCIACAO','GANHO','PERDIDO');
CREATE TYPE public.cliente_interesse_situacao AS ENUM ('INTERESSE','PROPOSTA','FECHADO','DESCARTADO');
CREATE TYPE public.cliente_interacao_tipo AS ENUM ('NOTA','CONTATO','MUDANCA_ETAPA');

-- TABELA PRINCIPAL
CREATE TABLE public.clientes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  tipo_cliente public.tipo_cliente NOT NULL DEFAULT 'PF',
  documento text,
  telefone text,
  email text,
  uf text,
  vendedor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  etapa public.cliente_etapa NOT NULL DEFAULT 'NOVO',
  origem text,
  motivo_perda text,
  observacoes text,
  criado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_clientes_vendedor ON public.clientes(vendedor_id);
CREATE INDEX idx_clientes_documento ON public.clientes(documento);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.clientes TO authenticated;
GRANT ALL ON public.clientes TO service_role;
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;

-- HELPERS
CREATE OR REPLACE FUNCTION public.cliente_gestao()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.tem_perfil(ARRAY['gerente_comercial','diretoria','administrador']::app_perfil[])
$$;
REVOKE ALL ON FUNCTION public.cliente_gestao() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cliente_gestao() TO authenticated;

CREATE OR REPLACE FUNCTION public.pode_ver_cliente(_cliente uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.clientes c
     WHERE c.id = _cliente
       AND (public.cliente_gestao() OR c.vendedor_id = auth.uid() OR c.criado_por = auth.uid())
  )
$$;
REVOKE ALL ON FUNCTION public.pode_ver_cliente(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_ver_cliente(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.pode_editar_cliente(_cliente uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.pode_ver_cliente(_cliente)
     AND public.tem_perfil(ARRAY['comercial','gerente_comercial','diretoria','administrador']::app_perfil[])
$$;
REVOKE ALL ON FUNCTION public.pode_editar_cliente(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pode_editar_cliente(uuid) TO authenticated;

-- POLICIES clientes
CREATE POLICY clientes_select ON public.clientes FOR SELECT TO authenticated
USING (public.cliente_gestao() OR vendedor_id = auth.uid() OR criado_por = auth.uid());

CREATE POLICY clientes_insert ON public.clientes FOR INSERT TO authenticated
WITH CHECK (
  public.tem_perfil(ARRAY['comercial','gerente_comercial','diretoria','administrador']::app_perfil[])
  AND (public.cliente_gestao() OR vendedor_id = auth.uid())
);

CREATE POLICY clientes_update ON public.clientes FOR UPDATE TO authenticated
USING (
  public.tem_perfil(ARRAY['comercial','gerente_comercial','diretoria','administrador']::app_perfil[])
  AND (public.cliente_gestao() OR vendedor_id = auth.uid() OR criado_por = auth.uid())
)
WITH CHECK (
  public.tem_perfil(ARRAY['comercial','gerente_comercial','diretoria','administrador']::app_perfil[])
  AND (public.cliente_gestao() OR vendedor_id = auth.uid())
);

CREATE POLICY clientes_delete ON public.clientes FOR DELETE TO authenticated
USING (public.cliente_gestao());

-- INTERESSES
CREATE TABLE public.cliente_interesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  custo numeric,
  situacao public.cliente_interesse_situacao NOT NULL DEFAULT 'INTERESSE',
  observacao text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (cliente_id, veiculo_id)
);
CREATE INDEX idx_cliente_interesses_cliente ON public.cliente_interesses(cliente_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.cliente_interesses TO authenticated;
GRANT ALL ON public.cliente_interesses TO service_role;
ALTER TABLE public.cliente_interesses ENABLE ROW LEVEL SECURITY;

CREATE POLICY cliente_interesses_select ON public.cliente_interesses FOR SELECT TO authenticated
USING (public.pode_ver_cliente(cliente_id));
CREATE POLICY cliente_interesses_insert ON public.cliente_interesses FOR INSERT TO authenticated
WITH CHECK (public.pode_editar_cliente(cliente_id));
CREATE POLICY cliente_interesses_update ON public.cliente_interesses FOR UPDATE TO authenticated
USING (public.pode_editar_cliente(cliente_id)) WITH CHECK (public.pode_editar_cliente(cliente_id));
CREATE POLICY cliente_interesses_delete ON public.cliente_interesses FOR DELETE TO authenticated
USING (public.pode_editar_cliente(cliente_id));

-- INTERACOES
CREATE TABLE public.cliente_interacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cliente_id uuid NOT NULL REFERENCES public.clientes(id) ON DELETE CASCADE,
  autor_id uuid,
  tipo public.cliente_interacao_tipo NOT NULL DEFAULT 'NOTA',
  texto text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_cliente_interacoes_cliente ON public.cliente_interacoes(cliente_id, created_at DESC);

GRANT SELECT, INSERT ON public.cliente_interacoes TO authenticated;
GRANT ALL ON public.cliente_interacoes TO service_role;
ALTER TABLE public.cliente_interacoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY cliente_interacoes_select ON public.cliente_interacoes FOR SELECT TO authenticated
USING (public.pode_ver_cliente(cliente_id));
CREATE POLICY cliente_interacoes_insert ON public.cliente_interacoes FOR INSERT TO authenticated
WITH CHECK (public.pode_editar_cliente(cliente_id) AND (autor_id IS NULL OR autor_id = auth.uid()));

-- TRIGGERS
CREATE TRIGGER trg_clientes_touch BEFORE UPDATE ON public.clientes
FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

CREATE TRIGGER trg_cliente_interesses_touch BEFORE UPDATE ON public.cliente_interesses
FOR EACH ROW EXECUTE FUNCTION public.tg_touch_updated_at();

CREATE OR REPLACE FUNCTION public.tg_cliente_etapa_historico()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.etapa IS DISTINCT FROM OLD.etapa THEN
    INSERT INTO public.cliente_interacoes (cliente_id, autor_id, tipo, texto)
    VALUES (NEW.id, auth.uid(), 'MUDANCA_ETAPA',
      'Etapa alterada de ' || OLD.etapa::text || ' para ' || NEW.etapa::text ||
      COALESCE(' · Motivo: ' || NULLIF(NEW.motivo_perda, ''), ''));
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_cliente_etapa AFTER UPDATE ON public.clientes
FOR EACH ROW EXECUTE FUNCTION public.tg_cliente_etapa_historico();
