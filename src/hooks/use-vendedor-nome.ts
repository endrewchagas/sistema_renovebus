import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/use-profile";

/** Nome completo do perfil informado (queda para `nome`). */
export function useNomeVendedor(userId: string | null | undefined) {
  return useQuery({
    queryKey: ["vendedor-nome", userId],
    enabled: !!userId,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("nome, nome_completo")
        .eq("id", userId!)
        .maybeSingle();
      return (data?.nome_completo || data?.nome || null) as string | null;
    },
  });
}

/** Nome completo do usuário logado, com o nome do token como valor imediato. */
export function useNomeVendedorLogado() {
  const { data: profile } = useProfile();
  const q = useNomeVendedor(profile?.id);
  return q.data || profile?.nome || "—";
}
