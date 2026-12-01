-- 1) Histórico de auditoria: somente leitura para usuários; escrita apenas via funções internas (SECURITY DEFINER).
REVOKE ALL ON TABLE public.historico_auditoria FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.historico_auditoria FROM authenticated;
GRANT SELECT ON TABLE public.historico_auditoria TO authenticated;
GRANT ALL ON TABLE public.historico_auditoria TO service_role;

-- 2) Perfis: remover acessos de anon e tirar o telefone do diretório interno.
REVOKE ALL ON TABLE public.profiles FROM anon;
REVOKE SELECT (telefone) ON TABLE public.profiles FROM authenticated;
-- o usuário continua podendo atualizar o próprio telefone (policy "profiles self update")
GRANT UPDATE (telefone) ON TABLE public.profiles TO authenticated;

-- Leitura do próprio telefone via função dedicada (nunca de terceiros).
CREATE OR REPLACE FUNCTION public.meu_telefone()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.telefone FROM public.profiles p WHERE p.id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.meu_telefone() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.meu_telefone() TO authenticated;
