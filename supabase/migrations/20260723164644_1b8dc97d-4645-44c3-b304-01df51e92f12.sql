CREATE OR REPLACE FUNCTION public.is_area_active(_areas app_area[])
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND ativo = true AND (area = ANY(_areas) OR area = 'admin')
  ) OR public.has_role(auth.uid(), 'admin')
$function$;