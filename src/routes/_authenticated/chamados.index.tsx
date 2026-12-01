import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useProfile } from "@/hooks/use-profile";
import { formatDateTime, diasDesde } from "@/lib/format";
import {
  SEMAFORO_BADGE,
  SEMAFORO_DOT,
  SEMAFORO_ETAPA_LABEL,
  semaforoEtapa,
} from "@/lib/sla";

import { CHAMADO_STATUS_LABEL } from "@/lib/trilhas";
import { rotuloTipoChamado } from "@/lib/etapas";
import type { Perfil } from "@/lib/perfis";

export const Route = createFileRoute("/_authenticated/chamados/")({
  head: () => ({
    meta: [
      { title: "Chamados da minha área — Workflow de Vendas" },
      { name: "description", content: "Fila de chamados abertos pelo Comercial para a sua área." },
      { property: "og:title", content: "Chamados da minha área" },
      { property: "og:description", content: "Documentação, multas e débitos, financeiro e preparação." },
    ],
  }),
  component: ChamadosArea,
});

const TIPOS_POR_PERFIL: Partial<Record<Perfil, string[]>> = {
  documentacao: ["DOCUMENTACAO"],
  multas_debitos: ["MULTAS_DEBITOS"],
  financeiro: ["FINANCEIRO"],
  manutencao: ["PREPARACAO", "ORCAMENTO"],
  administrador: ["DOCUMENTACAO", "MULTAS_DEBITOS", "FINANCEIRO", "PREPARACAO", "ORCAMENTO"],
  comercial: ["DOCUMENTACAO", "MULTAS_DEBITOS", "FINANCEIRO", "PREPARACAO"],
  gerente_comercial: ["DOCUMENTACAO", "MULTAS_DEBITOS", "FINANCEIRO", "PREPARACAO"],
};

function tipoLabel(t: string) {
  return rotuloTipoChamado(t);
}

function ChamadosArea() {
  const { data: profile } = useProfile();
  const perfil = (profile?.perfil ?? "consulta") as Perfil;
  const tipos = useMemo(() => TIPOS_POR_PERFIL[perfil] ?? [], [perfil]);
  const [somentePendentes, setSomentePendentes] = useState(true);

  const q = useQuery({
    enabled: tipos.length > 0,
    queryKey: ["chamados", "area", perfil, somentePendentes],
    refetchInterval: 60_000,
    queryFn: async () => {
      let query = supabase
        .from("chamados")
        .select(
          "id,codigo,tipo,status,aberto_em,prazo_sla,concluido_em,veiculo:veiculos!chamados_veiculo_id_fkey(id,prefixo_frota,prefixo,placa,modelo)",
        )
        .in("tipo", tipos as any)
        .order("aberto_em", { ascending: true });
      if (somentePendentes) query = query.in("status", ["ABERTO", "EM_ANDAMENTO", "PENDENTE_TERCEIRO"]);
      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });

  const ORDEM_TIPO = ["ORCAMENTO", "DOCUMENTACAO", "MULTAS_DEBITOS", "FINANCEIRO", "PREPARACAO"];

  const grupos = useMemo(() => {
    const mapa = new Map<string, any>();
    for (const c of (q.data ?? []) as any[]) {
      const v = c.veiculo;
      const key = v?.id ?? "sem-veiculo";
      let g = mapa.get(key);
      if (!g) {
        g = {
          key,
          veiculoId: v?.id ?? null,
          titulo: v
            ? `${v.prefixo_frota || v.prefixo || "—"} · ${v.placa || "s/placa"}`
            : "Sem veículo vinculado",
          modelo: v?.modelo ?? null,
          chamados: [] as any[],
          primeiraAbertura: null as string | null,
          ultimoPrazo: null as string | null,
        };
        mapa.set(key, g);
      }
      g.chamados.push(c);
      if (c.aberto_em && (!g.primeiraAbertura || c.aberto_em < g.primeiraAbertura)) {
        g.primeiraAbertura = c.aberto_em;
      }
      if (c.prazo_sla && (!g.ultimoPrazo || c.prazo_sla > g.ultimoPrazo)) {
        g.ultimoPrazo = c.prazo_sla;
      }
    }
    const lista = Array.from(mapa.values()).map((g) => {
      g.chamados.sort(
        (a: any, b: any) => ORDEM_TIPO.indexOf(a.tipo) - ORDEM_TIPO.indexOf(b.tipo),
      );
      g.pendentes = g.chamados.filter(
        (c: any) => c.status !== "CONCLUIDO" && c.status !== "CANCELADO",
      ).length;
      return g;
    });
    lista.sort((a, b) => {
      if (a.veiculoId === null) return 1;
      if (b.veiculoId === null) return -1;
      return String(a.primeiraAbertura ?? "9999").localeCompare(
        String(b.primeiraAbertura ?? "9999"),
      );
    });
    return lista;
  }, [q.data]);

  if (tipos.length === 0) {
    return (
      <div>
        <PageHeader title="Chamados" subtitle="Perfil sem fila de chamados" />
        <Card className="p-10 text-center text-sm text-muted-foreground">
          Seu perfil não recebe chamados de área.
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Chamados da minha área" subtitle="Acionamentos enviados pelo Comercial" />

      <div className="flex gap-2">
        <Button
          variant={somentePendentes ? "default" : "outline"}
          className="h-11"
          onClick={() => setSomentePendentes(true)}
        >
          Pendentes
        </Button>
        <Button
          variant={!somentePendentes ? "default" : "outline"}
          className="h-11"
          onClick={() => setSomentePendentes(false)}
        >
          Todos
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        {(["verde", "amarelo", "vermelho", "sem"] as const).map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className={`inline-block h-2.5 w-2.5 rounded-full ${SEMAFORO_DOT[s]}`} aria-hidden />
            {SEMAFORO_ETAPA_LABEL[s]}
          </span>
        ))}
      </div>

      {q.isLoading && <Skeleton className="h-48 w-full" />}

      {!q.isLoading && grupos.length === 0 && (
        <Card className="p-10 text-center text-sm text-muted-foreground">Nenhum chamado nesta fila.</Card>
      )}

      {!q.isLoading && grupos.length > 0 && (
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-border">
            {grupos.map((g) => (
              <li key={g.key} className="grid gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="truncate font-bold tabular">
                    {g.titulo}
                    {g.modelo ? (
                      <span className="ml-2 text-sm font-normal text-muted-foreground">{g.modelo}</span>
                    ) : null}
                  </div>

                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {g.chamados.map((c: any) => {
                      const s = semaforoEtapa(c.status, c.prazo_sla);
                      return (
                        <Link
                          key={c.id}
                          to={"/chamados/$id" as never}
                          params={{ id: c.id } as never}
                          className={`rounded-md px-2 py-1 text-xs font-semibold uppercase hover:underline ${SEMAFORO_BADGE[s]}`}
                          title={`${c.codigo} · ${CHAMADO_STATUS_LABEL[c.status] ?? c.status} · ${SEMAFORO_ETAPA_LABEL[s]}${c.prazo_sla ? ` · prazo ${formatDateTime(c.prazo_sla)}` : ""}`}
                        >
                          {tipoLabel(c.tipo)} · {c.codigo}
                        </Link>
                      );
                    })}
                  </div>

                  <div className="mt-1 text-xs text-muted-foreground">
                    {g.chamados.length} chamado(s) · {g.pendentes} pendente(s)
                    {g.primeiraAbertura ? ` · aberto há ${diasDesde(g.primeiraAbertura)} d` : ""}
                    {g.ultimoPrazo ? ` · último prazo ${formatDateTime(g.ultimoPrazo)}` : ""}
                  </div>
                </div>

                {g.veiculoId && (
                  <Button asChild variant="outline" className="h-12">
                    <Link to={"/veiculos/$id" as never} params={{ id: g.veiculoId } as never}>
                      Abrir veículo
                    </Link>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
