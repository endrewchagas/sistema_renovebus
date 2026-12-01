ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS telefone text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;

GRANT SELECT (telefone, avatar_url), UPDATE (telefone, avatar_url, nome, nome_completo) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.tg_profiles_bloqueia_autoescalacao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() = NEW.id AND NOT public.tem_perfil(ARRAY['administrador'::app_perfil]) THEN
    NEW.perfil := OLD.perfil;
    NEW.area := OLD.area;
    NEW.role := OLD.role;
    NEW.ativo := OLD.ativo;
    NEW.unidade := OLD.unidade;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_profiles_bloqueia_autoescalacao() FROM PUBLIC, anon;

DROP TRIGGER IF EXISTS profiles_bloqueia_autoescalacao ON public.profiles;
CREATE TRIGGER profiles_bloqueia_autoescalacao
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.tg_profiles_bloqueia_autoescalacao();