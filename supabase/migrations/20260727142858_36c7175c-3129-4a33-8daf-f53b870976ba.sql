-- 1. laudo agora pode existir sem pedido
ALTER TABLE public.laudos ALTER COLUMN pedido_id DROP NOT NULL;
ALTER TABLE public.laudo_itens ALTER COLUMN codigo DROP NOT NULL;
ALTER TABLE public.laudo_itens ALTER COLUMN titulo DROP NOT NULL;

-- 2. RLS por perfil/área
DROP POLICY IF EXISTS "laudos read area" ON public.laudos;
DROP POLICY IF EXISTS "laudos write manutencao" ON public.laudos;
DROP POLICY IF EXISTS "laudos update manutencao" ON public.laudos;
DROP POLICY IF EXISTS "laudos delete manutencao" ON public.laudos;
DROP POLICY IF EXISTS "itens read" ON public.laudo_itens;
DROP POLICY IF EXISTS "itens write" ON public.laudo_itens;
DROP POLICY IF EXISTS "itens update" ON public.laudo_itens;
DROP POLICY IF EXISTS "itens delete" ON public.laudo_itens;

CREATE POLICY "laudos leitura autenticada" ON public.laudos
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "laudos insert manutencao" ON public.laudos
  FOR INSERT TO authenticated WITH CHECK (public.pode_editar_area('manutencao'));
CREATE POLICY "laudos update manutencao" ON public.laudos
  FOR UPDATE TO authenticated
  USING (public.pode_editar_area('manutencao') AND status <> 'CONCLUIDO')
  WITH CHECK (public.pode_editar_area('manutencao'));
CREATE POLICY "laudos delete manutencao" ON public.laudos
  FOR DELETE TO authenticated USING (public.pode_editar_area('manutencao') AND status <> 'CONCLUIDO');

CREATE POLICY "itens leitura autenticada" ON public.laudo_itens
  FOR SELECT TO authenticated USING (public.is_authenticated_active());
CREATE POLICY "itens insert manutencao" ON public.laudo_itens
  FOR INSERT TO authenticated WITH CHECK (public.pode_editar_area('manutencao'));
CREATE POLICY "itens update manutencao" ON public.laudo_itens
  FOR UPDATE TO authenticated
  USING (public.pode_editar_area('manutencao')
         AND EXISTS (SELECT 1 FROM public.laudos l WHERE l.id = laudo_itens.laudo_id AND l.status <> 'CONCLUIDO'))
  WITH CHECK (public.pode_editar_area('manutencao'));
CREATE POLICY "itens delete manutencao" ON public.laudo_itens
  FOR DELETE TO authenticated
  USING (public.pode_editar_area('manutencao')
         AND EXISTS (SELECT 1 FROM public.laudos l WHERE l.id = laudo_itens.laudo_id AND l.status <> 'CONCLUIDO'));

-- 3. Abrir laudo de vistoria a partir de um chamado de orçamento
CREATE OR REPLACE FUNCTION public.abrir_laudo_vistoria(p_chamado uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_veiculo uuid;
  v_tipo chamado_tipo;
  v_status chamado_status;
  v_laudo uuid;
  v_km numeric;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('manutencao','administrador') THEN
    RAISE EXCEPTION 'Apenas a Manutenção pode abrir laudo de vistoria.';
  END IF;

  SELECT veiculo_id, tipo, status INTO v_veiculo, v_tipo, v_status
    FROM public.chamados WHERE id = p_chamado FOR UPDATE;
  IF v_veiculo IS NULL THEN RAISE EXCEPTION 'Chamado não encontrado.'; END IF;
  IF v_tipo <> 'ORCAMENTO' THEN RAISE EXCEPTION 'Laudo disponível apenas para chamados de orçamento.'; END IF;
  IF v_status IN ('CONCLUIDO','CANCELADO') THEN RAISE EXCEPTION 'Chamado já encerrado.'; END IF;

  SELECT id INTO v_laudo FROM public.laudos WHERE chamado_id = p_chamado LIMIT 1;
  IF v_laudo IS NOT NULL THEN RETURN v_laudo; END IF;

  SELECT quilometragem INTO v_km FROM public.veiculos WHERE id = v_veiculo;

  INSERT INTO public.laudos (chamado_id, veiculo_id, inspetor_id, user_id, data_vistoria, status, quilometragem)
  VALUES (p_chamado, v_veiculo, v_uid, v_uid, current_date, 'RASCUNHO', v_km::text)
  RETURNING id INTO v_laudo;

  INSERT INTO public.laudo_itens (laudo_id, codigo, titulo, bloco, localizacao, ordem, estado, severidade) VALUES
    (v_laudo,'1.1','Vista dianteira frontal','EXTERNA','Vista dianteira frontal',1,'',NULL),
    (v_laudo,'1.2','Lateral direita','EXTERNA','Lateral direita',2,'',NULL),
    (v_laudo,'1.3','Vista traseira','EXTERNA','Vista traseira',3,'',NULL),
    (v_laudo,'1.4','Conjunto de rodas e pneus','EXTERNA','Conjunto de rodas e pneus',4,'',NULL),
    (v_laudo,'2.1','Salão de passageiros (poltronas)','INTERNA','Salão de passageiros',5,'',NULL),
    (v_laudo,'2.2','Cockpit / painel de instrumentos','INTERNA','Cockpit / painel',6,'',NULL),
    (v_laudo,'2.3','Porta-pacotes e iluminação interna','INTERNA','Porta-pacotes',7,'',NULL),
    (v_laudo,'2.4','Piso interno e área de circulação','INTERNA','Piso interno',8,'',NULL);

  UPDATE public.chamados
     SET status = CASE WHEN status = 'ABERTO' THEN 'EM_ANDAMENTO'::chamado_status ELSE status END,
         responsavel_id = COALESCE(responsavel_id, v_uid)
   WHERE id = p_chamado;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('laudo', v_laudo, v_uid, 'criacao', 'status', 'RASCUNHO'),
         ('chamado', p_chamado, v_uid, 'status', 'status', 'EM_ANDAMENTO');

  RETURN v_laudo;
END $$;

-- 4. Devolver ao comercial
CREATE OR REPLACE FUNCTION public.concluir_laudo(p_laudo uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_perfil app_perfil;
  v_chamado uuid;
  v_veiculo uuid;
  v_status text;
  v_faltando int;
  v_sem_custo int;
  v_total numeric;
  v_solicitante uuid;
  v_codigo text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado.'; END IF;
  SELECT perfil INTO v_perfil FROM public.profiles WHERE id = v_uid AND ativo = true;
  IF v_perfil NOT IN ('manutencao','administrador') THEN
    RAISE EXCEPTION 'Apenas a Manutenção pode devolver o laudo ao comercial.';
  END IF;

  SELECT chamado_id, veiculo_id, status INTO v_chamado, v_veiculo, v_status
    FROM public.laudos WHERE id = p_laudo FOR UPDATE;
  IF v_veiculo IS NULL THEN RAISE EXCEPTION 'Laudo não encontrado.'; END IF;
  IF v_status = 'CONCLUIDO' THEN RAISE EXCEPTION 'Laudo já concluído.'; END IF;

  SELECT COUNT(*) INTO v_faltando FROM public.laudo_itens WHERE laudo_id = p_laudo AND severidade IS NULL;
  IF v_faltando > 0 THEN
    RAISE EXCEPTION 'Preencha a severidade de todos os itens (% pendente(s)).', v_faltando;
  END IF;

  SELECT COUNT(*) INTO v_sem_custo FROM public.laudo_itens
   WHERE laudo_id = p_laudo AND severidade IN ('REGULAR','RUIM') AND COALESCE(custo_estimado,0) <= 0;
  IF v_sem_custo > 0 THEN
    RAISE EXCEPTION 'Informe o custo estimado dos itens Regular/Ruim (% pendente(s)).', v_sem_custo;
  END IF;

  SELECT COALESCE(SUM(custo_estimado),0) INTO v_total FROM public.laudo_itens
   WHERE laudo_id = p_laudo AND severidade IN ('REGULAR','RUIM');

  UPDATE public.laudos
     SET status = 'CONCLUIDO', valor_total_orcado = v_total, updated_at = now()
   WHERE id = p_laudo;

  UPDATE public.veiculos
     SET custo_preparacao_orcado = v_total,
         status_veiculo = 'ORCAMENTO_CONCLUIDO',
         updated_at = now()
   WHERE id = v_veiculo;

  IF v_chamado IS NOT NULL THEN
    SELECT solicitante_id, codigo INTO v_solicitante, v_codigo FROM public.chamados WHERE id = v_chamado;
    UPDATE public.chamados
       SET status = 'CONCLUIDO', concluido_em = now()
     WHERE id = v_chamado;

    INSERT INTO public.comentarios (chamado_id, autor_id, texto)
    VALUES (v_chamado, v_uid,
      'Laudo de vistoria concluído e devolvido ao Comercial. Custo de preparação orçado: R$ ' ||
      to_char(v_total, 'FM999G999G990D00') || '.');

    INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
    VALUES ('chamado', v_chamado, v_uid, 'conclusao', 'status', 'CONCLUIDO');
  END IF;

  INSERT INTO public.historico_auditoria (entidade_tipo, entidade_id, usuario_id, acao, campo_alterado, valor_novo)
  VALUES ('laudo', p_laudo, v_uid, 'conclusao', 'valor_total_orcado', v_total::text),
         ('veiculo', v_veiculo, v_uid, 'status', 'status_veiculo', 'ORCAMENTO_CONCLUIDO');
END $$;

GRANT EXECUTE ON FUNCTION public.abrir_laudo_vistoria(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.concluir_laudo(uuid) TO authenticated;