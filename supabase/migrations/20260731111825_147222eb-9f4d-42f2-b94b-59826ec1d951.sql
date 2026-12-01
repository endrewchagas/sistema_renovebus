DROP POLICY IF EXISTS veiculos_insert ON public.veiculos;
CREATE POLICY veiculos_insert ON public.veiculos
  FOR INSERT TO authenticated
  WITH CHECK (pode_editar_area('admin'::app_area));