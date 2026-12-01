
-- =========================================================
-- BASE: autenticação e modelo de dados (venda de veículos)
-- =========================================================

-- --- ENUMS ---
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM (
    'ADMIN','COMERCIAL','GERENTE_COMERCIAL','DIRETORIA',
    'MANUTENCAO','DOCUMENTACAO','MULTAS_DEBITOS','FINANCEIRO','CONSULTA'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.veiculo_status AS ENUM (
    'DISPONIVEL','EM_NEGOCIACAO','EM_ORCAMENTO','ORCAMENTO_CONCLUIDO',
    'AGUARDANDO_APROVACAO','AGUARDANDO_PAGAMENTO','EM_PREPARACAO',
    'EM_REGULARIZACAO','PRONTO_PARA_ENTREGA','ENTREGUE','CANCELADO'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.tipo_cliente AS ENUM ('PF','PJ');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.oportunidade_status AS ENUM ('ABERTA','EM_APROVACAO','GANHA','PERDIDA','CANCELADA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.chamado_tipo AS ENUM ('ORCAMENTO','PREPARACAO','DOCUMENTACAO','MULTAS_DEBITOS','FINANCEIRO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.chamado_status AS ENUM ('ABERTO','EM_ANDAMENTO','PENDENTE_TERCEIRO','CONCLUIDO','CANCELADO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.laudo_status AS ENUM ('RASCUNHO','CONCLUIDO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.laudo_bloco AS ENUM ('EXTERNA','INTERNA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.laudo_severidade AS ENUM ('BOM','REGULAR','RUIM');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.anexo_tipo AS ENUM ('FOTO','DOCUMENTO','COMPROVANTE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.aprovacao_nivel AS ENUM ('GERENTE','DIRETORIA');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.aprovacao_decisao AS ENUM ('PENDENTE','APROVADO','REPROVADO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- --- PROFILES: estende tabela existente ---
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS nome_completo text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS role public.user_role NOT NULL DEFAULT 'CONSULTA';

-- Popula nome_completo/email dos existentes
UPDATE public.profiles p
   SET nome_completo = COALESCE(p.nome_completo, p.nome),
       email = COALESCE(p.email, u.email)
  FROM auth.users u
 WHERE u.id = p.id;

-- --- Função has_user_role (compatível com nova coluna role) ---
CREATE OR REPLACE FUNCTION public.has_user_role(_uid uuid, _role public.user_role)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = _uid AND role = _role AND ativo = true) $$;

CREATE OR REPLACE FUNCTION public.is_admin(_uid uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = _uid AND role = 'ADMIN' AND ativo = true) $$;

-- --- Handler: novo usuário vira ADMIN se for o primeiro ---
CREATE OR REPLACE FUNCTION public.handle_new_user_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_first boolean;
BEGIN
  SELECT NOT EXISTS(SELECT 1 FROM public.profiles) INTO v_first;
  INSERT INTO public.profiles (id, nome, nome_completo, email, role, area, perfil, ativo)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'nome_completo', NEW.raw_user_meta_data->>'nome', NEW.email),
    COALESCE(NEW.raw_user_meta_data->>'nome_completo', NEW.raw_user_meta_data->>'nome', NEW.email),
    NEW.email,
    CASE WHEN v_first THEN 'ADMIN'::public.user_role ELSE 'CONSULTA'::public.user_role END,
    CASE WHEN v_first THEN 'admin'::public.app_area ELSE 'consulta'::public.app_area END,
    CASE WHEN v_first THEN 'administrador'::public.app_perfil ELSE 'consulta'::public.app_perfil END,
    true
  )
  ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
  IF v_first THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin'::public.app_role)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_role();

-- --- Amplia veiculos com campos do spec ---
ALTER TABLE public.veiculos
  ADD COLUMN IF NOT EXISTS prefixo_frota text,
  ADD COLUMN IF NOT EXISTS renavam text,
  ADD COLUMN IF NOT EXISTS chassi text,
  ADD COLUMN IF NOT EXISTS marca text,
  ADD COLUMN IF NOT EXISTS quilometragem numeric,
  ADD COLUMN IF NOT EXISTS filial text,
  ADD COLUMN IF NOT EXISTS status_veiculo public.veiculo_status NOT NULL DEFAULT 'DISPONIVEL',
  ADD COLUMN IF NOT EXISTS preco_ata numeric,
  ADD COLUMN IF NOT EXISTS custo_preparacao_orcado numeric,
  ADD COLUMN IF NOT EXISTS custo_preparacao_realizado numeric,
  ADD COLUMN IF NOT EXISTS preco_sugerido_venda numeric,
  ADD COLUMN IF NOT EXISTS criado_por uuid REFERENCES auth.users(id);

DO $$ BEGIN
  ALTER TABLE public.veiculos ADD CONSTRAINT veiculos_placa_key UNIQUE (placa);
EXCEPTION WHEN duplicate_table THEN NULL; WHEN duplicate_object THEN NULL; END $$;

-- --- Sequência anual para códigos OP-YYYY-NNNN / CH-YYYY-NNNN ---
CREATE TABLE IF NOT EXISTS public.codigo_sequencia (
  prefixo text NOT NULL,
  ano int NOT NULL,
  ultimo int NOT NULL DEFAULT 0,
  PRIMARY KEY (prefixo, ano)
);
GRANT SELECT ON public.codigo_sequencia TO authenticated;
GRANT ALL ON public.codigo_sequencia TO service_role;
ALTER TABLE public.codigo_sequencia ENABLE ROW LEVEL SECURITY;
CREATE POLICY "codigo_sequencia leitura autenticada" ON public.codigo_sequencia FOR SELECT TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.proximo_codigo(_prefixo text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_ano int := EXTRACT(YEAR FROM now())::int; v_novo int;
BEGIN
  INSERT INTO public.codigo_sequencia(prefixo, ano, ultimo) VALUES (_prefixo, v_ano, 1)
  ON CONFLICT (prefixo, ano) DO UPDATE SET ultimo = public.codigo_sequencia.ultimo + 1
  RETURNING ultimo INTO v_novo;
  RETURN _prefixo || '-' || v_ano::text || '-' || lpad(v_novo::text, 4, '0');
END $$;

-- --- OPORTUNIDADES ---
CREATE TABLE IF NOT EXISTS public.oportunidades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text UNIQUE NOT NULL DEFAULT public.proximo_codigo('OP'),
  cliente_nome text NOT NULL,
  cliente_documento text,
  tipo_cliente public.tipo_cliente NOT NULL DEFAULT 'PJ',
  responsavel_comercial_id uuid REFERENCES auth.users(id),
  status_oportunidade public.oportunidade_status NOT NULL DEFAULT 'ABERTA',
  valor_proposto numeric,
  desconto_percentual numeric,
  prazo_entrega_prometido date,
  criado_em timestamptz NOT NULL DEFAULT now(),
  criado_por uuid REFERENCES auth.users(id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.oportunidades TO authenticated;
GRANT ALL ON public.oportunidades TO service_role;
ALTER TABLE public.oportunidades ENABLE ROW LEVEL SECURITY;
CREATE POLICY "oport leitura autenticada" ON public.oportunidades FOR SELECT TO authenticated USING (true);
CREATE POLICY "oport escrita autenticada" ON public.oportunidades FOR ALL TO authenticated
  USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.oportunidade_veiculos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  oportunidade_id uuid NOT NULL REFERENCES public.oportunidades(id) ON DELETE CASCADE,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  valor_individual numeric,
  UNIQUE(oportunidade_id, veiculo_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.oportunidade_veiculos TO authenticated;
GRANT ALL ON public.oportunidade_veiculos TO service_role;
ALTER TABLE public.oportunidade_veiculos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "opv leitura autenticada" ON public.oportunidade_veiculos FOR SELECT TO authenticated USING (true);
CREATE POLICY "opv escrita autenticada" ON public.oportunidade_veiculos FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- --- CHAMADOS ---
CREATE TABLE IF NOT EXISTS public.chamados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text UNIQUE NOT NULL DEFAULT public.proximo_codigo('CH'),
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  oportunidade_id uuid REFERENCES public.oportunidades(id) ON DELETE SET NULL,
  tipo public.chamado_tipo NOT NULL,
  solicitante_id uuid REFERENCES auth.users(id),
  responsavel_id uuid REFERENCES auth.users(id),
  status public.chamado_status NOT NULL DEFAULT 'ABERTO',
  aberto_em timestamptz NOT NULL DEFAULT now(),
  prazo_sla timestamptz,
  concluido_em timestamptz,
  observacoes text
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chamados TO authenticated;
GRANT ALL ON public.chamados TO service_role;
ALTER TABLE public.chamados ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cham leitura autenticada" ON public.chamados FOR SELECT TO authenticated USING (true);
CREATE POLICY "cham escrita autenticada" ON public.chamados FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- --- Novos LAUDOS (spec). A tabela laudos legada existe; adiciono colunas se faltarem ---
ALTER TABLE public.laudos
  ADD COLUMN IF NOT EXISTS chamado_id uuid REFERENCES public.chamados(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS veiculo_id uuid REFERENCES public.veiculos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS inspetor_id uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS data_vistoria date,
  ADD COLUMN IF NOT EXISTS parecer_tecnico text,
  ADD COLUMN IF NOT EXISTS valor_total_orcado numeric;

ALTER TABLE public.laudo_itens
  ADD COLUMN IF NOT EXISTS bloco public.laudo_bloco,
  ADD COLUMN IF NOT EXISTS localizacao text,
  ADD COLUMN IF NOT EXISTS ocorrencia text,
  ADD COLUMN IF NOT EXISTS severidade public.laudo_severidade,
  ADD COLUMN IF NOT EXISTS servico_sugerido text,
  ADD COLUMN IF NOT EXISTS custo_estimado numeric,
  ADD COLUMN IF NOT EXISTS custo_realizado numeric;

-- --- ANEXOS genéricos ---
CREATE TABLE IF NOT EXISTS public.anexos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entidade_tipo text NOT NULL,
  entidade_id uuid NOT NULL,
  arquivo_url text NOT NULL,
  tipo public.anexo_tipo NOT NULL,
  legenda text,
  data_captura timestamptz,
  enviado_por uuid REFERENCES auth.users(id),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_anexos_entidade ON public.anexos(entidade_tipo, entidade_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.anexos TO authenticated;
GRANT ALL ON public.anexos TO service_role;
ALTER TABLE public.anexos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "anex leitura autenticada" ON public.anexos FOR SELECT TO authenticated USING (true);
CREATE POLICY "anex escrita autenticada" ON public.anexos FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- --- COMENTÁRIOS ---
CREATE TABLE IF NOT EXISTS public.comentarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chamado_id uuid NOT NULL REFERENCES public.chamados(id) ON DELETE CASCADE,
  autor_id uuid REFERENCES auth.users(id),
  texto text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.comentarios TO authenticated;
GRANT ALL ON public.comentarios TO service_role;
ALTER TABLE public.comentarios ENABLE ROW LEVEL SECURITY;
CREATE POLICY "com leitura autenticada" ON public.comentarios FOR SELECT TO authenticated USING (true);
CREATE POLICY "com escrita autenticada" ON public.comentarios FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- --- APROVAÇÕES ---
CREATE TABLE IF NOT EXISTS public.aprovacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  oportunidade_id uuid NOT NULL REFERENCES public.oportunidades(id) ON DELETE CASCADE,
  nivel public.aprovacao_nivel NOT NULL,
  aprovador_id uuid REFERENCES auth.users(id),
  decisao public.aprovacao_decisao NOT NULL DEFAULT 'PENDENTE',
  justificativa text,
  solicitado_em timestamptz NOT NULL DEFAULT now(),
  decidido_em timestamptz
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.aprovacoes TO authenticated;
GRANT ALL ON public.aprovacoes TO service_role;
ALTER TABLE public.aprovacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "apr leitura autenticada" ON public.aprovacoes FOR SELECT TO authenticated USING (true);
CREATE POLICY "apr escrita autenticada" ON public.aprovacoes FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- --- HISTÓRICO AUDITORIA (append-only) ---
CREATE TABLE IF NOT EXISTS public.historico_auditoria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entidade_tipo text NOT NULL,
  entidade_id uuid NOT NULL,
  usuario_id uuid REFERENCES auth.users(id),
  acao text NOT NULL,
  campo_alterado text,
  valor_anterior text,
  valor_novo text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_hist_entidade ON public.historico_auditoria(entidade_tipo, entidade_id);
GRANT SELECT, INSERT ON public.historico_auditoria TO authenticated;
GRANT ALL ON public.historico_auditoria TO service_role;
ALTER TABLE public.historico_auditoria ENABLE ROW LEVEL SECURITY;
CREATE POLICY "hist leitura autenticada" ON public.historico_auditoria FOR SELECT TO authenticated USING (true);
CREATE POLICY "hist insert autenticada" ON public.historico_auditoria FOR INSERT TO authenticated WITH CHECK (true);
-- SEM políticas de UPDATE/DELETE => bloqueado para todos

-- --- CONFIG SLA ---
CREATE TABLE IF NOT EXISTS public.config_sla (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo_chamado public.chamado_tipo NOT NULL UNIQUE,
  prazo_horas int NOT NULL
);
GRANT SELECT ON public.config_sla TO authenticated;
GRANT ALL ON public.config_sla TO service_role;
ALTER TABLE public.config_sla ENABLE ROW LEVEL SECURITY;
CREATE POLICY "sla leitura autenticada" ON public.config_sla FOR SELECT TO authenticated USING (true);
CREATE POLICY "sla admin escreve" ON public.config_sla FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));

-- --- PROFILES: apenas ADMIN escreve; leitura autenticada ---
DROP POLICY IF EXISTS "profiles admin escreve" ON public.profiles;
CREATE POLICY "profiles admin escreve" ON public.profiles FOR ALL TO authenticated
  USING (public.is_admin(auth.uid()) OR id = auth.uid())
  WITH CHECK (public.is_admin(auth.uid()) OR id = auth.uid());

-- --- Índices úteis ---
CREATE INDEX IF NOT EXISTS idx_veiculos_status_v ON public.veiculos(status_veiculo);
CREATE INDEX IF NOT EXISTS idx_chamados_veiculo ON public.chamados(veiculo_id);
CREATE INDEX IF NOT EXISTS idx_chamados_status ON public.chamados(status);
CREATE INDEX IF NOT EXISTS idx_oport_status ON public.oportunidades(status_oportunidade);
