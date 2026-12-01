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
import { ETAPAS_COM_CHAMADO } from "@/lib/etapas";
import { formatDateTime } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/admin/sla")({
  head: () => ({
    meta: [
      { title: "Prazos de SLA — Workflow de Vendas" },
      {
        name: "description",
        content: "Defina o prazo em horas de cada tipo de chamado usado no semáforo das filas.",
      },
      { property: "og:title", content: "Prazos de SLA" },
      { property: "og:description", content: "Configuração de prazos por tipo de chamado." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ConfigSla,
});

/** Rótulos e ordem derivam da fonte única das etapas (src/lib/etapas.ts). */
const TIPO_LABEL: Record<string, string> = Object.fromEntries(
  ETAPAS_COM_CHAMADO.map((e) => [e.tipoChamado as string, `${e.numeroRotulo ?? e.numero}. ${e.rotulo}`]),
);

const TIPOS_ORDEM: string[] = ETAPAS_COM_CHAMADO.map((e) => e.tipoChamado as string);



function ConfigSla() {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const isAdmin = profile?.perfil === "administrador";
  const [valores, setValores] = useState<Record<string, string>>({});

  const q = useQuery({
    queryKey: ["config-sla", "admin"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("config_sla")
        .select("id,tipo_chamado,prazo_horas,updated_at")
        .order("tipo_chamado");
      if (error) throw error;
      const rows = data ?? [];
      return [...rows].sort(
        (a: any, b: any) =>
          TIPOS_ORDEM.indexOf(a.tipo_chamado) - TIPOS_ORDEM.indexOf(b.tipo_chamado),
      );
    },
  });

  useEffect(() => {
    if (!q.data) return;
    setValores(
      Object.fromEntries(q.data.map((r: any) => [r.id, String(r.prazo_horas ?? 0)])),
    );
  }, [q.data]);

  const salvar = useMutation({
    mutationFn: async () => {
      for (const row of q.data ?? []) {
        const horas = Number(valores[(row as any).id]);
        if (!Number.isFinite(horas) || horas < 1 || horas > 8760) {
          throw new Error("Informe um prazo entre 1 e 8760 horas.");
        }
        const { data: atualizados, error } = await supabase
          .from("config_sla")
          .update({ prazo_horas: Math.round(horas) })
          .eq("id", (row as any).id)
          .select("id");
        if (error) throw error;
        if (!atualizados || atualizados.length === 0) {
          throw new Error("Sem permissão para alterar o SLA. Fale com o Administrador.");
        }
      }
    },
    onSuccess: () => {
      toast.success("Prazos de SLA atualizados.");
      qc.invalidateQueries({ queryKey: ["config-sla"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Não foi possível salvar."),
  });

  if (!isAdmin) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        Apenas o Administrador pode configurar os prazos de SLA.
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Prazos de SLA"
        subtitle="Prazo em horas para conclusão de cada tipo de chamado. O prazo é calculado automaticamente na abertura."
        back
        fallbackTo="/acompanhamento"
      />

      <Card className="border-status-aguardando bg-status-aguardando/10 p-4 text-sm">
        <strong>Prazos provisórios.</strong> Os prazos vigentes de SLA são provisórios e devem ser
        revistos com as áreas antes de virarem referência oficial de cobrança. Em especial,{" "}
        <strong>Contrato (72h), Nota fiscal (24h) e Entrega (48h)</strong> foram carregados como
        valores iniciais de referência e <strong>não foram acordados com as áreas</strong>.
      </Card>

      {q.isLoading ? (
        <Skeleton className="h-56" />
      ) : (
        <Card className="space-y-4 p-4">
          {(q.data ?? []).map((row: any) => (
            <div key={row.id} className="grid gap-2 sm:grid-cols-[1fr_180px] sm:items-end">
              <div>
                <Label htmlFor={`sla-${row.id}`}>
                  {TIPO_LABEL[row.tipo_chamado] ?? row.tipo_chamado}
                </Label>
                <p className="text-xs text-muted-foreground">
                  Semáforo: verde até 24h do vencimento, amarelo abaixo disso, vermelho após vencer.
                </p>
                <p className="text-xs text-muted-foreground">
                  Última alteração:{" "}
                  {row.updated_at ? formatDateTime(row.updated_at) : "—"}
                </p>
              </div>
              <Input
                id={`sla-${row.id}`}
                type="number"
                min={1}
                max={8760}
                inputMode="numeric"
                className="h-12 text-base"
                value={valores[row.id] ?? ""}
                onChange={(e) =>
                  setValores((v) => ({ ...v, [row.id]: e.target.value }))
                }
              />
            </div>
          ))}
          <div className="flex justify-end pt-2">
            <Button
              className="h-12 px-6"
              disabled={salvar.isPending}
              onClick={() => salvar.mutate()}
            >
              {salvar.isPending ? "Salvando…" : "Salvar prazos"}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
