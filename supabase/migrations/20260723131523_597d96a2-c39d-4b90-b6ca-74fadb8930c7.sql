
CREATE OR REPLACE FUNCTION public.mover_pedido(
  p_pedido uuid,
  p_novo_status text,
  p_comentario text DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_area app_area;
  v_status_atual text;
  v_laudo_id uuid;
  v_itens_faltando int;
  v_fotos int;
  v_permitido boolean := false;
  v_area_requerida app_area;
  v_ja_teve_laudo boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado.';
  END IF;

  v_area := public.get_area(v_uid);
  IF v_area IS NULL THEN
    RAISE EXCEPTION 'Perfil inativo ou sem área definida.';
  END IF;

  SELECT status INTO v_status_atual FROM public.pedidos WHERE id = p_pedido FOR UPDATE;
  IF v_status_atual IS NULL THEN
    RAISE EXCEPTION 'Pedido não encontrado.';
  END IF;

  -- Tabela de transições: (de -> para, área requerida)
  IF v_status_atual = 'RASCUNHO' AND p_novo_status IN ('SOLICITADO','CANCELADO') THEN
    v_area_requerida := 'comercial';
  ELSIF v_status_atual = 'SOLICITADO' AND p_novo_status IN ('EM_ANALISE','AGUARDANDO_INFO') THEN
    v_area_requerida := 'manutencao';
  ELSIF v_status_atual = 'EM_ANALISE' AND p_novo_status IN ('LAUDO_EMITIDO','AGUARDANDO_INFO') THEN
    v_area_requerida := 'manutencao';
  ELSIF v_status_atual = 'AGUARDANDO_INFO' AND p_novo_status IN ('SOLICITADO','CANCELADO') THEN
    v_area_requerida := 'comercial';
  ELSIF v_status_atual = 'LAUDO_EMITIDO' AND p_novo_status IN ('APROVADO','REPROVADO','EM_ANALISE') THEN
    v_area_requerida := 'comercial';
  ELSE
    RAISE EXCEPTION 'Transição inválida: de "%" para "%".', v_status_atual, p_novo_status;
  END IF;

  IF v_area <> v_area_requerida AND v_area <> 'admin' THEN
    RAISE EXCEPTION 'Sua área ("%") não pode mover o pedido de "%" para "%". Requer área "%".',
      v_area, v_status_atual, p_novo_status, v_area_requerida;
  END IF;

  -- Ao entrar em SOLICITADO pela primeira vez, cria laudo + 8 itens padrão
  IF p_novo_status = 'SOLICITADO' THEN
    SELECT EXISTS(SELECT 1 FROM public.laudos WHERE pedido_id = p_pedido) INTO v_ja_teve_laudo;
    IF NOT v_ja_teve_laudo THEN
      INSERT INTO public.laudos (pedido_id, user_id, prefixo, placa, modelo_chassi, quilometragem, status)
      SELECT p.id, v_uid, p.prefixo, p.placa, p.modelo_chassi, p.quilometragem::text, 'rascunho'
        FROM public.pedidos p WHERE p.id = p_pedido
      RETURNING id INTO v_laudo_id;

      INSERT INTO public.laudo_itens (laudo_id, codigo, titulo, descricao, ordem, estado) VALUES
        (v_laudo_id,'1.1','Vista Dianteira Frontal','Estado da grade, para-brisa (sem trincas aparentes) e pintura do capô.',1,'BOM ESTADO'),
        (v_laudo_id,'1.2','Lateral Direita (Portões e Lataria)','Alinhamento de chapas, ausência de amassados profundos e adesivagem íntegra.',2,'BOM ESTADO'),
        (v_laudo_id,'1.3','Vista Traseira / Capô Traseiro','Lanternas traseiras operacionais e revestimento do parachoque.',3,'BOM ESTADO'),
        (v_laudo_id,'1.4','Conjunto de Rodas e Pneus','Sulcos dos pneus em conformidade e calotas limpas/fixadas.',4,'BOM ESTADO'),
        (v_laudo_id,'2.1','Salão de Passageiros (Poltronas)','Revestimento em tecido sem rasgos, braços e cintos de segurança instalados.',5,'BOM ESTADO'),
        (v_laudo_id,'2.2','Cockpit / Painel de Instrumentos','Volante, botões de comando do ar-condicionado e multimídia preservados.',6,'BOM ESTADO'),
        (v_laudo_id,'2.3','Porta-pacotes e Iluminação Interna','Leds de leitura e compartimentos superiores sem avarias estruturais.',7,'BOM ESTADO'),
        (v_laudo_id,'2.4','Piso Interno e Área de Circulação','Piso amadeirado revestido, corrimãos firmes e limpeza geral realizada.',8,'BOM ESTADO');
    END IF;
  END IF;

  -- Ao entrar em EM_ANALISE, marca responsável
  IF p_novo_status = 'EM_ANALISE' THEN
    UPDATE public.pedidos SET responsavel_id = v_uid WHERE id = p_pedido;
  END IF;

  -- Ao emitir laudo, valida completude
  IF p_novo_status = 'LAUDO_EMITIDO' THEN
    SELECT id INTO v_laudo_id FROM public.laudos WHERE pedido_id = p_pedido;
    IF v_laudo_id IS NULL THEN
      RAISE EXCEPTION 'Não é possível emitir laudo: nenhum laudo vinculado a este pedido.';
    END IF;

    SELECT COUNT(*) INTO v_itens_faltando
      FROM public.laudo_itens
     WHERE laudo_id = v_laudo_id
       AND (estado IS NULL OR btrim(estado) = '');
    IF v_itens_faltando > 0 THEN
      RAISE EXCEPTION 'Não é possível emitir laudo: % item(ns) sem estado preenchido.', v_itens_faltando;
    END IF;

    SELECT COUNT(*) INTO v_fotos FROM public.laudo_fotos WHERE laudo_id = v_laudo_id;
    IF v_fotos < 1 THEN
      RAISE EXCEPTION 'Não é possível emitir laudo: é necessário ao menos 1 foto anexada.';
    END IF;
  END IF;

  UPDATE public.pedidos SET status = p_novo_status, updated_at = now() WHERE id = p_pedido;

  INSERT INTO public.pedido_eventos (pedido_id, de_status, para_status, autor_id, comentario)
  VALUES (p_pedido, v_status_atual, p_novo_status, v_uid, p_comentario);
END;
$$;

REVOKE ALL ON FUNCTION public.mover_pedido(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mover_pedido(uuid, text, text) TO authenticated;
