DROP POLICY IF EXISTS entrega_info_read ON public.chamado_entrega_info;
DROP POLICY IF EXISTS entrega_info_write ON public.chamado_entrega_info;
DROP POLICY IF EXISTS nf_info_read ON public.chamado_nf_info;
DROP POLICY IF EXISTS nf_info_write ON public.chamado_nf_info;
DROP POLICY IF EXISTS entrega_checklist_read ON public.entrega_checklist_itens;
DROP POLICY IF EXISTS entrega_checklist_write ON public.entrega_checklist_itens;

CREATE POLICY entrega_info_read ON public.chamado_entrega_info FOR SELECT TO authenticated USING (is_authenticated_active());
CREATE POLICY entrega_info_write ON public.chamado_entrega_info FOR ALL TO authenticated USING (pode_editar_area('comercial'::app_area)) WITH CHECK (pode_editar_area('comercial'::app_area));

CREATE POLICY nf_info_read ON public.chamado_nf_info FOR SELECT TO authenticated USING (is_authenticated_active());
CREATE POLICY nf_info_write ON public.chamado_nf_info FOR ALL TO authenticated USING (pode_editar_area('comercial'::app_area)) WITH CHECK (pode_editar_area('comercial'::app_area));

CREATE POLICY entrega_checklist_read ON public.entrega_checklist_itens FOR SELECT TO authenticated USING (is_authenticated_active());
CREATE POLICY entrega_checklist_write ON public.entrega_checklist_itens FOR ALL TO authenticated USING (pode_editar_area('comercial'::app_area)) WITH CHECK (pode_editar_area('comercial'::app_area));

REVOKE ALL ON public.chamado_entrega_info FROM anon;
REVOKE ALL ON public.chamado_nf_info FROM anon;
REVOKE ALL ON public.entrega_checklist_itens FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chamado_entrega_info TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chamado_nf_info TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.entrega_checklist_itens TO authenticated;
GRANT ALL ON public.chamado_entrega_info TO service_role;
GRANT ALL ON public.chamado_nf_info TO service_role;
GRANT ALL ON public.entrega_checklist_itens TO service_role;