
-- ============ NOTIFICAÇÕES ============
CREATE TABLE public.notificacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  destinatario_id uuid NOT NULL,
  tipo text NOT NULL,
  titulo text NOT NULL,
  mensagem text,
  entidade_tipo text,
  entidade_id uuid,
  link text,
  lida boolean NOT NULL DEFAULT false,
  lida_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, UPDATE ON public.notificacoes TO authenticated;
GRANT ALL ON public.notificacoes TO service_role;

ALTER TABLE public.notificacoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Usuário vê suas notificações"
  ON public.notificacoes FOR SELECT TO authenticated
  USING (destinatario_id = auth.uid());

CREATE POLICY "Usuário marca suas notificações como lidas"
  ON public.notificacoes FOR UPDATE TO authenticated
  USING (destinatario_id = auth.uid())
  WITH CHECK (destinatario_id = auth.uid());

CREATE INDEX idx_notificacoes_dest ON public.notificacoes (destinatario_id, lida, criado_em DESC);
CREATE INDEX idx_notificacoes_entidade ON public.notificacoes (entidade_tipo, entidade_id, tipo);
CREATE INDEX idx_hist_aud_entidade ON public.historico_auditoria (entidade_tipo, entidade_id, criado_em DESC);

-- ============ HELPERS ============
CREATE OR REPLACE FUNCTION public.notificar(
  _dest uuid, _tipo text, _titulo text, _msg text,
  _ent_tipo text, _ent_id uuid, _link text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _dest IS NULL THEN RETURN; END IF;
  INSERT INTO public.notificacoes (destinatario_id, tipo, titulo, mensagem, entidade_tipo, entidade_id, link)
  VALUES (_dest, _tipo, _titulo, _msg, _ent_tipo, _ent_id, _link);
END $$;

CREATE OR REPLACE FUNCTION public.notificar_perfis(
  _perfis app_perfil[], _tipo text, _titulo text, _msg text,
  _ent_tipo text, _ent_id uuid, _link text, _excluir uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.notificacoes (destinatario_id, tipo, titulo, mensagem, entidade_tipo, entidade_id, link)
  SELECT p.id, _tipo, _titulo, _msg, _ent_tipo, _ent_id, _link
    FROM public.profiles p
   WHERE p.ativo = true AND p.perfil = ANY(_perfis)
     AND (_excluir IS NULL OR p.id <> _excluir);
END $$;

CREATE OR REPLACE FUNCTION public.chamado_tipo_perfis(_tipo chamado_tipo)
RETURNS app_perfil[] LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE _tipo
    WHEN 'ORCAMENTO' THEN ARRAY['manutencao']::app_perfil[]
    WHEN 'PREPARACAO' THEN ARRAY['manutencao']::app_perfil[]
    WHEN 'DOCUMENTACAO' THEN ARRAY['documentacao']::app_perfil[]
    WHEN 'MULTAS_DEBITOS' THEN ARRAY['multas_debitos']::app_perfil[]
    WHEN 'FINANCEIRO' THEN ARRAY['financeiro']::app_perfil[]
  END
$$;

-- auditoria idempotente dentro da mesma transação
CREATE OR REPLACE FUNCTION public.auditar(
  _ent_tipo text, _ent_id uuid, _acao text, _campo text, _antes text, _depois text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.historico_auditoria h
     WHERE h.entidade_tipo = _ent_tipo AND h.entidade_id = _ent_id
       AND h.acao = _acao AND COALESCE(h.campo_alterado,'') = COALESCE(_campo,'')
       AND COALESCE(h.valor_novo,'') = COALESCE(_depois,'')
       AND h.criado_em >= now()
  ) THEN RETURN; END IF;

  INSERT INTO public.historico_auditoria
    (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_anterior, valor_novo)
  VALUES (_ent_tipo, _ent_id, auth.uid(), _acao, _campo, _antes, _depois);
END $$;

-- ============ SLA AUTOMÁTICO ============
CREATE OR REPLACE FUNCTION public.tg_chamado_sla()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_horas int;
BEGIN
  IF NEW.prazo_sla IS NULL THEN
    SELECT prazo_horas INTO v_horas FROM public.config_sla WHERE tipo_chamado = NEW.tipo;
    IF v_horas IS NOT NULL THEN
      NEW.prazo_sla := COALESCE(NEW.aberto_em, now()) + make_interval(hours => v_horas);
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_chamado_sla BEFORE INSERT ON public.chamados
FOR EACH ROW EXECUTE FUNCTION public.tg_chamado_sla();

-- ============ CHAMADOS: auditoria + notificações ============
CREATE OR REPLACE FUNCTION public.tg_chamado_eventos()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_veic text;
BEGIN
  SELECT COALESCE(v.prefixo_frota, v.prefixo, v.placa, 'veículo')
    INTO v_veic FROM public.veiculos v WHERE v.id = NEW.veiculo_id;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.auditar('chamado', NEW.id, 'criacao', 'status', NULL, NEW.status::text);
    PERFORM public.notificar_perfis(
      public.chamado_tipo_perfis(NEW.tipo), 'CHAMADO_ABERTO',
      'Novo chamado ' || NEW.tipo::text,
      'Chamado ' || NEW.codigo || ' aberto para o veículo ' || COALESCE(v_veic,'—') || '.',
      'chamado', NEW.id, '/chamados/' || NEW.id::text, NEW.solicitante_id);
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM public.auditar('chamado', NEW.id, 'status', 'status', OLD.status::text, NEW.status::text);
    IF NEW.status = 'CONCLUIDO' THEN
      PERFORM public.notificar(NEW.solicitante_id, 'CHAMADO_CONCLUIDO',
        'Chamado concluído',
        'O chamado ' || NEW.codigo || ' (' || NEW.tipo::text || ') do veículo ' || COALESCE(v_veic,'—') || ' foi concluído.',
        'chamado', NEW.id, '/chamados/' || NEW.id::text);
    END IF;
  END IF;

  IF NEW.responsavel_id IS DISTINCT FROM OLD.responsavel_id THEN
    PERFORM public.auditar('chamado', NEW.id, 'atribuicao', 'responsavel_id',
      OLD.responsavel_id::text, NEW.responsavel_id::text);
  END IF;

  RETURN NEW;
END $$;

CREATE TRIGGER trg_chamado_eventos AFTER INSERT OR UPDATE ON public.chamados
FOR EACH ROW EXECUTE FUNCTION public.tg_chamado_eventos();

-- ============ COMENTÁRIOS ============
CREATE OR REPLACE FUNCTION public.tg_comentario_eventos()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_codigo text; v_sol uuid; v_resp uuid;
BEGIN
  SELECT codigo, solicitante_id, responsavel_id INTO v_codigo, v_sol, v_resp
    FROM public.chamados WHERE id = NEW.chamado_id;

  PERFORM public.auditar('chamado', NEW.chamado_id, 'comentario', 'texto', NULL, left(NEW.texto, 200));

  INSERT INTO public.notificacoes (destinatario_id, tipo, titulo, mensagem, entidade_tipo, entidade_id, link)
  SELECT DISTINCT d, 'COMENTARIO', 'Novo comentário',
         'Novo comentário no chamado ' || COALESCE(v_codigo,'') || '.',
         'chamado', NEW.chamado_id, '/chamados/' || NEW.chamado_id::text
    FROM unnest(ARRAY[v_sol, v_resp]) AS d
   WHERE d IS NOT NULL AND d <> COALESCE(NEW.autor_id, '00000000-0000-0000-0000-000000000000'::uuid);

  RETURN NEW;
END $$;

CREATE TRIGGER trg_comentario_eventos AFTER INSERT ON public.comentarios
FOR EACH ROW EXECUTE FUNCTION public.tg_comentario_eventos();

-- ============ APROVAÇÕES ============
CREATE OR REPLACE FUNCTION public.tg_aprovacao_eventos()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_perfis app_perfil[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.auditar('aprovacao', NEW.id, 'criacao', 'decisao', NULL, NEW.decisao::text);
    v_perfis := CASE WHEN NEW.nivel = 'GERENTE'
                     THEN ARRAY['gerente_comercial','diretoria']::app_perfil[]
                     ELSE ARRAY['diretoria']::app_perfil[] END;
    PERFORM public.notificar_perfis(v_perfis, 'APROVACAO_SOLICITADA',
      'Aprovação de desconto pendente',
      'Nova solicitação de aprovação com desconto de ' || COALESCE(NEW.desconto_percentual::text,'—') || '%.',
      'aprovacao', NEW.id, '/aprovacoes', NEW.solicitante_id);
    RETURN NEW;
  END IF;

  IF NEW.decisao IS DISTINCT FROM OLD.decisao THEN
    PERFORM public.auditar('aprovacao', NEW.id, 'decisao', 'decisao', OLD.decisao::text, NEW.decisao::text);
    PERFORM public.notificar(NEW.solicitante_id, 'APROVACAO_DECIDIDA',
      'Solicitação ' || lower(NEW.decisao::text),
      COALESCE(NEW.comentario_decisao, 'Sem comentário.'),
      'aprovacao', NEW.id, '/aprovacoes');
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_aprovacao_eventos AFTER INSERT OR UPDATE ON public.aprovacoes
FOR EACH ROW EXECUTE FUNCTION public.tg_aprovacao_eventos();

-- ============ VEÍCULOS ============
CREATE OR REPLACE FUNCTION public.tg_veiculo_auditoria()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.auditar('veiculo', NEW.id, 'criacao', 'status_veiculo', NULL, NEW.status_veiculo::text);
    RETURN NEW;
  END IF;
  IF NEW.status_veiculo IS DISTINCT FROM OLD.status_veiculo THEN
    PERFORM public.auditar('veiculo', NEW.id, 'status', 'status_veiculo',
      OLD.status_veiculo::text, NEW.status_veiculo::text);
  END IF;
  IF NEW.valor_de_venda IS DISTINCT FROM OLD.valor_de_venda THEN
    PERFORM public.auditar('veiculo', NEW.id, 'alteracao', 'valor_de_venda',
      OLD.valor_de_venda::text, NEW.valor_de_venda::text);
  END IF;
  IF NEW.custo_preparacao_realizado IS DISTINCT FROM OLD.custo_preparacao_realizado THEN
    PERFORM public.auditar('veiculo', NEW.id, 'alteracao', 'custo_preparacao_realizado',
      OLD.custo_preparacao_realizado::text, NEW.custo_preparacao_realizado::text);
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_veiculo_auditoria AFTER INSERT OR UPDATE ON public.veiculos
FOR EACH ROW EXECUTE FUNCTION public.tg_veiculo_auditoria();

-- ============ LAUDOS ============
CREATE OR REPLACE FUNCTION public.tg_laudo_auditoria()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.auditar('laudo', NEW.id, 'criacao', 'status', NULL, NEW.status);
  ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
    PERFORM public.auditar('laudo', NEW.id, 'status', 'status', OLD.status, NEW.status);
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER trg_laudo_auditoria AFTER INSERT OR UPDATE ON public.laudos
FOR EACH ROW EXECUTE FUNCTION public.tg_laudo_auditoria();

-- ============ ANEXOS / FOTOS / RECEBIMENTOS ============
CREATE OR REPLACE FUNCTION public.tg_anexo_auditoria()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.auditar(NEW.entidade_tipo, NEW.entidade_id, 'upload_anexo', 'arquivo_url', NULL, NEW.arquivo_url);
  RETURN NEW;
END $$;

CREATE TRIGGER trg_anexo_auditoria AFTER INSERT ON public.anexos
FOR EACH ROW EXECUTE FUNCTION public.tg_anexo_auditoria();

CREATE OR REPLACE FUNCTION public.tg_laudo_foto_auditoria()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.auditar('laudo', NEW.laudo_id, 'upload_anexo', 'foto', NULL, NEW.storage_path);
  RETURN NEW;
END $$;

CREATE TRIGGER trg_laudo_foto_auditoria AFTER INSERT ON public.laudo_fotos
FOR EACH ROW EXECUTE FUNCTION public.tg_laudo_foto_auditoria();

-- ============ CHAMADOS VENCIDOS ============
CREATE OR REPLACE FUNCTION public.notificar_chamados_vencidos()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count int := 0; r record;
BEGIN
  FOR r IN
    SELECT c.id, c.codigo, c.tipo, c.solicitante_id, c.responsavel_id, c.prazo_sla
      FROM public.chamados c
     WHERE c.prazo_sla IS NOT NULL AND c.prazo_sla < now()
       AND c.status NOT IN ('CONCLUIDO','CANCELADO')
       AND NOT EXISTS (
         SELECT 1 FROM public.notificacoes n
          WHERE n.entidade_tipo = 'chamado' AND n.entidade_id = c.id AND n.tipo = 'CHAMADO_VENCIDO')
  LOOP
    INSERT INTO public.notificacoes (destinatario_id, tipo, titulo, mensagem, entidade_tipo, entidade_id, link)
    SELECT DISTINCT d, 'CHAMADO_VENCIDO', 'Chamado vencido',
           'O chamado ' || r.codigo || ' (' || r.tipo::text || ') ultrapassou o prazo de SLA.',
           'chamado', r.id, '/chamados/' || r.id::text
      FROM unnest(ARRAY[r.solicitante_id, r.responsavel_id]) AS d
     WHERE d IS NOT NULL;

    INSERT INTO public.notificacoes (destinatario_id, tipo, titulo, mensagem, entidade_tipo, entidade_id, link)
    SELECT p.id, 'CHAMADO_VENCIDO', 'Chamado vencido',
           'O chamado ' || r.codigo || ' (' || r.tipo::text || ') ultrapassou o prazo de SLA.',
           'chamado', r.id, '/chamados/' || r.id::text
      FROM public.profiles p
     WHERE p.ativo = true AND p.perfil = ANY(public.chamado_tipo_perfis(r.tipo))
       AND p.id NOT IN (SELECT n.destinatario_id FROM public.notificacoes n
                         WHERE n.entidade_id = r.id AND n.tipo = 'CHAMADO_VENCIDO');

    PERFORM public.auditar('chamado', r.id, 'sla_vencido', 'prazo_sla', r.prazo_sla::text, 'VENCIDO');
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END $$;

REVOKE ALL ON FUNCTION public.notificar(uuid,text,text,text,text,uuid,text) FROM public, anon;
REVOKE ALL ON FUNCTION public.notificar_perfis(app_perfil[],text,text,text,text,uuid,text,uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.auditar(text,uuid,text,text,text,text) FROM public, anon;
REVOKE ALL ON FUNCTION public.notificar_chamados_vencidos() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.notificar_chamados_vencidos() TO authenticated, service_role;

-- ============ CONFIG SLA: apenas ADMIN edita ============
DROP POLICY IF EXISTS "config_sla_admin_write" ON public.config_sla;
CREATE POLICY "config_sla_admin_write" ON public.config_sla
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
