CREATE UNIQUE INDEX IF NOT EXISTS clientes_documento_unico
  ON public.clientes (documento) WHERE documento IS NOT NULL;