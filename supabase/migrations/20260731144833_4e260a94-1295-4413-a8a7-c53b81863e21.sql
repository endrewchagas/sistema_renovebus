CREATE OR REPLACE FUNCTION public.tg_profiles_bloqueia_autoescalacao()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() = NEW.id AND NOT public.tem_perfil(ARRAY['administrador'::app_perfil]) THEN
    NEW.perfil := OLD.perfil;
    NEW.area := OLD.area;
    NEW.role := OLD.role;
    NEW.ativo := OLD.ativo;
  END IF;
  RETURN NEW;
END;
$function$;