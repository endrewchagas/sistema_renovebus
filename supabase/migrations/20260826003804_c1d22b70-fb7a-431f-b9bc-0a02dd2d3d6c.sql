DROP POLICY IF EXISTS "arquivos permitidos nos buckets do sistema" ON storage.objects;

CREATE POLICY "arquivos permitidos nos buckets do sistema"
ON storage.objects
AS RESTRICTIVE
FOR ALL
TO authenticated
USING (true)
WITH CHECK (
  bucket_id NOT IN ('laudo-fotos','documentos-restritos','avatares')
  OR public.arquivo_permitido(metadata)
);