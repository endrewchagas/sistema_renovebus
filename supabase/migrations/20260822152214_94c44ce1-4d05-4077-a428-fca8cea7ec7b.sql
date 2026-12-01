-- Enforce allowlist de formato e limite de 15 MB nos buckets, fora da interface.
CREATE OR REPLACE FUNCTION public.arquivo_permitido(_metadata jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT coalesce(_metadata->>'mimetype', '') IN
           ('image/jpeg','image/png','image/webp','application/pdf')
     AND coalesce((_metadata->>'size')::bigint, 0) <= 15728640
$$;

REVOKE ALL ON FUNCTION public.arquivo_permitido(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.arquivo_permitido(jsonb) TO authenticated, service_role;

DROP POLICY IF EXISTS "arquivos permitidos nos buckets do sistema" ON storage.objects;
CREATE POLICY "arquivos permitidos nos buckets do sistema"
ON storage.objects
AS RESTRICTIVE
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id NOT IN ('laudo-fotos','documentos-restritos')
  OR public.arquivo_permitido(metadata)
);