DROP POLICY IF EXISTS "entrega_info_read" ON public.chamado_entrega_info;
CREATE POLICY "entrega_info_read"
ON public.chamado_entrega_info
FOR SELECT
TO authenticated
USING (public.pode_ver_dado_comercial());

DROP POLICY IF EXISTS "entrega_checklist_read" ON public.entrega_checklist_itens;
CREATE POLICY "entrega_checklist_read"
ON public.entrega_checklist_itens
FOR SELECT
TO authenticated
USING (public.pode_ver_dado_comercial());