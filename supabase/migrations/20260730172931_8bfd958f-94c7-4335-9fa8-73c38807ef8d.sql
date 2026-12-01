-- 1) Coluna email deixa de ser legível pelo cliente (privilégio de coluna)
REVOKE SELECT ON public.profiles FROM authenticated;
GRANT SELECT (id, nome, nome_completo, area, unidade, ativo, perfil, role, created_at, updated_at)
  ON public.profiles TO authenticated;
REVOKE SELECT ON public.profiles FROM anon;
GRANT ALL ON public.profiles TO service_role;

-- 2) Admin não pode alterar os próprios papéis
DROP POLICY IF EXISTS "Admins manage roles" ON public.user_roles;

CREATE POLICY "Admins insert roles others"
  ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') AND user_id <> auth.uid());

CREATE POLICY "Admins update roles others"
  ON public.user_roles FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') AND user_id <> auth.uid())
  WITH CHECK (public.has_role(auth.uid(), 'admin') AND user_id <> auth.uid());

CREATE POLICY "Admins delete roles others"
  ON public.user_roles FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') AND user_id <> auth.uid());

-- 3) Trilha de auditoria de papéis
CREATE OR REPLACE FUNCTION public.tg_user_roles_auditoria()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.auditar('user_role', NEW.user_id, 'concessao_papel', 'role', NULL, NEW.role::text);
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    PERFORM public.auditar('user_role', NEW.user_id, 'alteracao_papel', 'role', OLD.role::text, NEW.role::text);
    RETURN NEW;
  ELSE
    PERFORM public.auditar('user_role', OLD.user_id, 'remocao_papel', 'role', OLD.role::text, NULL);
    RETURN OLD;
  END IF;
END $$;

DROP TRIGGER IF EXISTS trg_user_roles_auditoria ON public.user_roles;
CREATE TRIGGER trg_user_roles_auditoria
AFTER INSERT OR UPDATE OR DELETE ON public.user_roles
FOR EACH ROW EXECUTE FUNCTION public.tg_user_roles_auditoria();