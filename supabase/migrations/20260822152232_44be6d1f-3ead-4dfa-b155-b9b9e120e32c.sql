CREATE OR REPLACE FUNCTION public.arquivo_permitido(_metadata jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT coalesce(_metadata->>'mimetype', '') IN
           ('image/jpeg','image/png','image/webp','application/pdf')
     AND coalesce((_metadata->>'size')::bigint, 0) <= 15728640
$$;