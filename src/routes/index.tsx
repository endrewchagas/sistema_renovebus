import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { rotaInicial } from "@/lib/acessos";
import type { Perfil } from "@/lib/perfis";
import {profileQueryOptions} from "@/hooks/use-profile";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Acesso ao Workflow de Venda de Veículos Desmobilizados" },
      {
        name: "description",
        content:
          "Workflow de Venda de Veículos Desmobilizados: status, responsável, prazo e trilha de auditoria.",
      },
    ],

  }),
  // A entrada do sistema é única: "/" apenas encaminha.
  beforeLoad: async ({context}) => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      throw redirect({ to: "/auth", search: {} });
    }
    const perfilRow = await context.queryClient.ensureQueryData(profileQueryOptions());
    throw redirect({ to: rotaInicial(perfilRow?.perfil as Perfil | undefined) as never });
  },
  component: () => null,
});
