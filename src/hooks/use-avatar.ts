import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const CHAVE_AVATAR = ["avatar-perfil"] as const;

/**
 * Foto do usuário logado. O bucket é privado: a exibição usa URL assinada
 * temporária, renovada pelo cache do React Query.
 */
export function useAvatarUrl() {
  return useQuery({
    queryKey: CHAVE_AVATAR,
    queryFn: async (): Promise<string | null> => {
      const { data: userRes } = await supabase.auth.getUser();
      const user = userRes.user;
      if (!user) return null;
      const { data } = await supabase
        .from("profiles")
        .select("avatar_url")
        .eq("id", user.id)
        .maybeSingle();
      const caminho = data?.avatar_url;
      if (!caminho) return null;
      const { data: assinada } = await supabase.storage
        .from("avatares")
        .createSignedUrl(caminho, 3600);
      return assinada?.signedUrl ?? null;
    },
    staleTime: 30 * 60_000,
    gcTime: 60 * 60_000,
    refetchOnWindowFocus: false,
  });
}
