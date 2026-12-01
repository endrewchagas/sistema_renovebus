-- e-mail deixa de ser legível pelo cliente (coluna sem privilégio de leitura)
REVOKE SELECT ON public.profiles FROM authenticated;
GRANT SELECT (id, nome, nome_completo, perfil, area, unidade, ativo, role, created_at, updated_at)
  ON public.profiles TO authenticated;

-- diretório interno: usuários ativos veem os demais perfis (sem e-mail, por privilégio de coluna)
DROP POLICY IF EXISTS "profiles self read" ON public.profiles;
CREATE POLICY "profiles diretorio interno" ON public.profiles FOR SELECT TO authenticated
USING (id = auth.uid() OR public.is_authenticated_active());