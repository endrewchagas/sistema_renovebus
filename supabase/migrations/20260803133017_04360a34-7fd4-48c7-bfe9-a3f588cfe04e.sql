CREATE OR REPLACE FUNCTION public.hom_criar_veiculo(p_sufixo text, p_ata numeric, p_status veiculo_status)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; v_seq text;
BEGIN
  v_seq := to_char(clock_timestamp(),'HH24MISSUS') || floor(random()*900+100)::text;
  INSERT INTO public.veiculos (prefixo, prefixo_frota, placa, modelo, modelo_chassi, marca,
    ano_fabricacao, ano_modelo, unidade, filial, empresa, status, status_veiculo, preco_ata,
    quilometragem, demonstracao, criado_por, observ_veiculo)
  VALUES ('HOM-'||p_sufixo, 'HOM-'||p_sufixo, 'HOM'||right(v_seq,4),
    'Ônibus Homologação '||p_sufixo, 'Mercedes-Benz O500', 'MARCOPOLO',
    2012, 2013, 'Matriz', 'Matriz', 'Renove', 'CADASTRADO', p_status, p_ata,
    780000, true, auth.uid(), 'Registro de demonstração criado pelo gerador de cenários de homologação.')
  RETURNING id INTO v_id;
  RETURN v_id;
END $function$;

ALTER TABLE public.veiculos DROP COLUMN IF EXISTS chassi;