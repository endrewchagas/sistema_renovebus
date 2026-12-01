DROP POLICY IF EXISTS "avatares leitura autenticada" ON storage.objects;
CREATE POLICY "avatares leitura autenticada" ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'avatares');

DROP POLICY IF EXISTS "avatares envio proprio" ON storage.objects;
CREATE POLICY "avatares envio proprio" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'avatares' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatares update proprio" ON storage.objects;
CREATE POLICY "avatares update proprio" ON storage.objects
FOR UPDATE TO authenticated
USING (bucket_id = 'avatares' AND (storage.foldername(name))[1] = auth.uid()::text)
WITH CHECK (bucket_id = 'avatares' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "avatares delete proprio" ON storage.objects;
CREATE POLICY "avatares delete proprio" ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'avatares' AND (storage.foldername(name))[1] = auth.uid()::text);