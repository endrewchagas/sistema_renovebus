import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/app-shell";
import { CarregandoAcesso } from "@/components/carregando-acesso";
import { profileQueryOptions } from "@/hooks/use-profile";
import { aplicarSimulacao } from "@/lib/modo-visualizacao";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  // Sessão e perfil são resolvidos ANTES de qualquer renderização: menu, guardas
  // e telas recebem o perfil pronto e nunca exibem um estado provisório errado.
  beforeLoad: async ({ context, location }) => {
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    if (!session?.user) {
      throw redirect({ to: "/auth", search: { redirect: location.href } });
    }

    const profile = await context.queryClient.ensureQueryData(profileQueryOptions());

    if (!profile?.perfil) {
      throw redirect({ to: "/sem-acesso", search: { motivo: "sem_perfil" as const } });
    }
    if (profile.ativo === false) {
      throw redirect({ to: "/sem-acesso", search: { motivo: "inativo" as const } });
    }

    // Interface segue o perfil simulado (só admin consegue ativar); o usuário
    // da sessão e as permissões reais permanecem inalterados.
    return { user: session.user, profile: aplicarSimulacao(profile), profileReal: profile };
  },
  pendingMs: 0,
  pendingComponent: CarregandoAcesso,
  component: AppShell,
});
