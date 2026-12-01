DO $migration$
DECLARE
  v_orcamento record;
  v_chamado uuid;
  v_codigo text;
BEGIN
  FOR v_orcamento IN
    SELECT DISTINCT ON (c.veiculo_id)
           c.veiculo_id,
           c.oportunidade_id,
           c.solicitante_id
      FROM public.chamados c
     WHERE c.tipo = 'ORCAMENTO'::public.chamado_tipo
       AND c.status <> 'CANCELADO'::public.chamado_status
       AND NOT EXISTS (
         SELECT 1
           FROM public.chamados retirada
          WHERE retirada.veiculo_id = c.veiculo_id
            AND retirada.tipo = 'RETIRADA_EMBARCADOS'::public.chamado_tipo
            AND retirada.status <> 'CANCELADO'::public.chamado_status
       )
     ORDER BY c.veiculo_id, c.aberto_em DESC, c.id DESC
  LOOP
    v_codigo := public.proximo_codigo('CH');

    BEGIN
      INSERT INTO public.chamados (
        codigo,
        veiculo_id,
        oportunidade_id,
        tipo,
        escopo,
        solicitante_id,
        status,
        observacoes
      ) VALUES (
        v_codigo,
        v_orcamento.veiculo_id,
        v_orcamento.oportunidade_id,
        'RETIRADA_EMBARCADOS'::public.chamado_tipo,
        'VEICULO'::public.chamado_escopo,
        v_orcamento.solicitante_id,
        'ABERTO'::public.chamado_status,
        'Aberto automaticamente para regularizar orçamento anterior à implantação da etapa de retirada de embarcados.'
      )
      RETURNING id INTO v_chamado;
    EXCEPTION WHEN unique_violation THEN
      CONTINUE;
    END;

    INSERT INTO public.chamado_embarcados_info (chamado_id)
    VALUES (v_chamado)
    ON CONFLICT (chamado_id) DO NOTHING;

    INSERT INTO public.embarcado_itens (
      chamado_id,
      tipo_equipamento_id,
      retirado
    )
    SELECT v_chamado, equipamento.id, false
      FROM public.tipos_equipamento_embarcado equipamento
     WHERE equipamento.ativo
     ORDER BY equipamento.ordem, equipamento.nome;

    PERFORM public.auditar(
      'chamado',
      v_chamado,
      'ABERTURA_AUTOMATICA',
      'tipo',
      NULL,
      'RETIRADA_EMBARCADOS'
    );
  END LOOP;
END
$migration$;