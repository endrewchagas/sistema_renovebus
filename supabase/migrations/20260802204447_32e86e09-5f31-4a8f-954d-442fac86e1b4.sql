-- Deixa explícita a política de escrita da tabela de sequência de códigos.
-- A numeração é gerada exclusivamente por public.proximo_codigo (SECURITY DEFINER,
-- de propriedade do owner do schema, que ignora RLS). Nenhum papel do Data API
-- pode escrever diretamente.

REVOKE ALL ON public.codigo_sequencia FROM anon;
REVOKE ALL ON public.codigo_sequencia FROM authenticated;
GRANT SELECT ON public.codigo_sequencia TO authenticated;
GRANT ALL ON public.codigo_sequencia TO service_role;

ALTER TABLE public.codigo_sequencia ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "codigo_sequencia sem insercao direta" ON public.codigo_sequencia;
DROP POLICY IF EXISTS "codigo_sequencia sem atualizacao direta" ON public.codigo_sequencia;
DROP POLICY IF EXISTS "codigo_sequencia sem exclusao direta" ON public.codigo_sequencia;

CREATE POLICY "codigo_sequencia sem insercao direta"
  ON public.codigo_sequencia FOR INSERT TO authenticated
  WITH CHECK (false);

CREATE POLICY "codigo_sequencia sem atualizacao direta"
  ON public.codigo_sequencia FOR UPDATE TO authenticated
  USING (false) WITH CHECK (false);

CREATE POLICY "codigo_sequencia sem exclusao direta"
  ON public.codigo_sequencia FOR DELETE TO authenticated
  USING (false);
