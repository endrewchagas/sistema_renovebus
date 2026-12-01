-- PARTE A: políticas de storage alinhadas ao processo
DROP POLICY IF EXISTS "read own laudo photos" ON storage.objects;
DROP POLICY IF EXISTS "insert own laudo photos" ON storage.objects;
DROP POLICY IF EXISTS "update own laudo photos" ON storage.objects;
DROP POLICY IF EXISTS "delete own laudo photos" ON storage.objects;
DROP POLICY IF EXISTS "laudo-fotos read" ON storage.objects;
DROP POLICY IF EXISTS "laudo-fotos insert" ON storage.objects;
DROP POLICY IF EXISTS "laudo-fotos update" ON storage.objects;
DROP POLICY IF EXISTS "laudo-fotos delete" ON storage.objects;

CREATE POLICY "laudo-fotos leitura ativa" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'laudo-fotos' AND public.is_authenticated_active());

CREATE POLICY "laudo-fotos insere ativa" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'laudo-fotos'
    AND public.is_authenticated_active()
    AND (storage.foldername(name))[1] = (auth.uid())::text
  );

CREATE POLICY "laudo-fotos atualiza dono" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'laudo-fotos' AND ((storage.foldername(name))[1] = (auth.uid())::text OR public.tem_perfil(ARRAY['administrador']::public.app_perfil[])))
  WITH CHECK (bucket_id = 'laudo-fotos' AND ((storage.foldername(name))[1] = (auth.uid())::text OR public.tem_perfil(ARRAY['administrador']::public.app_perfil[])));

CREATE POLICY "laudo-fotos remove dono" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'laudo-fotos' AND ((storage.foldername(name))[1] = (auth.uid())::text OR public.tem_perfil(ARRAY['administrador']::public.app_perfil[])));

-- PARTE D: registro central de anexos
ALTER TABLE public.anexos ADD COLUMN IF NOT EXISTS nome_arquivo text;
ALTER TABLE public.anexos ADD COLUMN IF NOT EXISTS tamanho_bytes bigint;
ALTER TABLE public.anexos ADD COLUMN IF NOT EXISTS origem text;
CREATE INDEX IF NOT EXISTS idx_anexos_origem ON public.anexos (origem);