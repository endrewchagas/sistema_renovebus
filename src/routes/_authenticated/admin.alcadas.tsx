import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/use-profile";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authenticated/admin/alcadas")({
  head: () => ({
    meta: [
      { title: "Alçadas de desconto — Workflow de Vendas" },
      { name: "description", content: "Configure o desconto máximo permitido para Comercial, Gerente Comercial e Diretoria." },
      { property: "og:title", content: "Alçadas de desconto" },
      { property: "og:description", content: "Limites de desconto por nível de aprovação." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ConfigAlcadas,
});

const NIVEL_LABEL: Record<string, string> = {
  COMERCIAL: "Comercial",
  GERENTE_COMERCIAL: "Gerente Comercial",
  DIRETORIA: "Diretoria (acima do gerente)",
};

function ConfigAlcadas() {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const isAdmin = profile?.perfil === "administrador";
  const [valores, setValores] = useState<Record<string, string>>({});

  const q = useQuery({
    queryKey: ["config-alcadas", "admin"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("config_alcadas")
        .select("id,nivel,desconto_maximo_percentual")
        .order("desconto_maximo_percentual");
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!q.data) return;
    setValores(
      Object.fromEntries(
        q.data.map((a: any) => [a.id, String(Number(a.desconto_maximo_percentual ?? 0))]),
      ),
    );
  }, [q.data]);

  const salvar = useMutation({
    mutationFn: async () => {
      for (const a of q.data ?? []) {
        const novo = Number((valores[(a as any).id] ?? "").replace(",", "."));
        if (!Number.isFinite(novo) || novo < 0 || novo > 100) {
          throw new Error(`Informe um percentual entre 0 e 100 para ${NIVEL_LABEL[(a as any).nivel]}.`);
        }
        const { error } = await supabase
          .from("config_alcadas")
          .update({ desconto_maximo_percentual: novo })
          .eq("id", (a as any).id);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Alçadas atualizadas.");
      qc.invalidateQueries({ queryKey: ["config-alcadas"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Não foi possível salvar."),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        back
        title="Alçadas de desconto"
        subtitle="Desconto máximo permitido por nível antes de exigir aprovação"
      />
      <Card className="p-4">
        {q.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="space-y-4">
            {(q.data ?? []).map((a: any) => (
              <div key={a.id} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_160px] sm:items-end">
                <Label htmlFor={a.id}>{NIVEL_LABEL[a.nivel] ?? a.nivel}</Label>
                <Input
                  id={a.id}
                  className="h-12 tabular-nums"
                  inputMode="decimal"
                  disabled={!isAdmin}
                  value={valores[a.id] ?? ""}
                  onChange={(e) =>
                    setValores((v) => ({ ...v, [a.id]: e.target.value.replace(/[^\d.,]/g, "") }))
                  }
                />
              </div>
            ))}
            {isAdmin ? (
              <Button className="h-12" disabled={salvar.isPending} onClick={() => salvar.mutate()}>
                {salvar.isPending ? "Salvando…" : "Salvar alçadas"}
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">
                Somente o Administrador pode alterar estes limites.
              </p>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
