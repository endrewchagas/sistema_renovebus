import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { rotaInicial } from "@/lib/acessos";
import type { Perfil } from "@/lib/perfis";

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
  beforeLoad: async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      throw redirect({ to: "/auth", search: {} });
    }
    const { data: perfilRow } = await supabase
      .from("profiles")
      .select("perfil")
      .eq("id", data.session.user.id)
      .maybeSingle();
    throw redirect({ to: rotaInicial(perfilRow?.perfil as Perfil | undefined) as never });
  },
  component: () => null,
});
