ALTER TABLE public.anexos ADD COLUMN IF NOT EXISTS bucket text NOT NULL DEFAULT 'laudo-fotos';

DROP POLICY IF EXISTS docs_restritos_select ON storage.objects;
CREATE POLICY docs_restritos_select ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'documentos-restritos' AND (
    public.pode_editar_area('comercial'::app_area)
    OR public.pode_editar_area('financeiro'::app_area)
    OR public.pode_editar_area('documentacao'::app_area)
    OR public.pode_editar_area('admin'::app_area)
  )
);

DROP POLICY IF EXISTS docs_restritos_insert ON storage.objects;
CREATE POLICY docs_restritos_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'documentos-restritos'
  AND (storage.foldername(name))[1] = auth.uid()::text
  AND (
    public.pode_editar_area('comercial'::app_area)
    OR public.pode_editar_area('financeiro'::app_area)
    OR public.pode_editar_area('documentacao'::app_area)
    OR public.pode_editar_area('admin'::app_area)
  )
);

DROP POLICY IF EXISTS docs_restritos_update ON storage.objects;
CREATE POLICY docs_restritos_update ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'documentos-restritos'
  AND (storage.foldername(name))[1] = auth.uid()::text
  AND (
    public.pode_editar_area('comercial'::app_area)
    OR public.pode_editar_area('financeiro'::app_area)
    OR public.pode_editar_area('documentacao'::app_area)
    OR public.pode_editar_area('admin'::app_area)
  )
)
WITH CHECK (
  bucket_id = 'documentos-restritos'
  AND (storage.foldername(name))[1] = auth.uid()::text
  AND (
    public.pode_editar_area('comercial'::app_area)
    OR public.pode_editar_area('financeiro'::app_area)
    OR public.pode_editar_area('documentacao'::app_area)
    OR public.pode_editar_area('admin'::app_area)
  )
);

DROP POLICY IF EXISTS docs_restritos_delete ON storage.objects;
CREATE POLICY docs_restritos_delete ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'documentos-restritos'
  AND (storage.foldername(name))[1] = auth.uid()::text
  AND (
    public.pode_editar_area('comercial'::app_area)
    OR public.pode_editar_area('financeiro'::app_area)
    OR public.pode_editar_area('documentacao'::app_area)
    OR public.pode_editar_area('admin'::app_area)
  )
);