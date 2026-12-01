import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { ShieldAlert, LogOut } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { clearCachedProfile } from "@/hooks/use-profile";
import { useQueryClient } from "@tanstack/react-query";

const searchSchema = z.object({
  motivo: z.enum(["sem_perfil", "inativo"]).catch("sem_perfil"),
});

export const Route = createFileRoute("/sem-acesso")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Acesso pendente — Workflow de Vendas" },
      {
        name: "description",
        content:
          "Sua conta ainda não tem perfil liberado no Workflow de Venda de Veículos Desmobilizados.",
      },
      {
        property: "og:title",
        content: "Acesso pendente — Workflow de Venda de Veículos Desmobilizados",
      },
      {
        property: "og:description",
        content: "Sua conta precisa de liberação do administrador para usar o sistema.",
      },
    ],
  }),
  component: SemAcesso,
});

function SemAcesso() {
  const { motivo } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();

  async function sair() {
    await qc.cancelQueries();
    qc.clear();
    clearCachedProfile();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const inativo = motivo === "inativo";

  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted px-4 py-10">
      <Card className="max-w-xl space-y-4 p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <ShieldAlert className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-foreground">
              {inativo ? "Seu acesso está desativado" : "Seu acesso ainda não foi liberado"}
            </h1>
            <p className="text-sm text-muted-foreground">
              Você entrou no sistema, mas ainda não pode usar as telas de trabalho.
            </p>
          </div>
        </div>

        <p className="text-base text-foreground">
          {inativo
            ? "Sua conta existe, porém está marcada como inativa. Enquanto estiver assim, nenhuma tela do processo de venda fica disponível."
            : "Sua conta ainda não tem um perfil atribuído (Comercial, Manutenção, Financeiro, etc.). O perfil define quais telas você enxerga."}
        </p>

        <p className="text-base text-muted-foreground">
          Procure o <strong className="text-foreground">Administrador do sistema</strong> e peça a
          liberação do seu perfil. Depois disso, saia e entre novamente para que a mudança valha.
        </p>

        <Button onClick={sair} className="min-h-12 w-full sm:w-auto">
          <LogOut className="mr-2 h-4 w-4" /> Sair e entrar novamente
        </Button>
      </Card>
    </div>
  );
}
