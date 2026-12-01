import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/use-profile";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  BarraFiltros,
  CarregandoBloco,
  EstadoVazio,
  Kpi,
  Linha,
  TabelaResponsiva,
  type CartaoItem,
} from "@/components/painel-ui";
import { formatBRL, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { invalidarProcesso } from "@/lib/invalidar";

export const Route = createFileRoute("/_authenticated/aprovacoes")({
  head: () => ({
    meta: [
      { title: "Aprovações de desconto — Workflow de Vendas" },
      {
        name: "description",
        content:
          "Pendências e histórico de decisões de desconto, com indicadores do período e exportação em CSV.",
      },
      { property: "og:title", content: "Aprovações de desconto" },
      {
        property: "og:description",
        content: "Aprove descontos e reveja as decisões já tomadas, com valores e comentários.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Aprovacoes,
});

type Periodo = "mes" | "mes_anterior" | "90d" | "tudo";

const PERIODO_LABEL: Record<Periodo, string> = {
  mes: "Mês atual",
  mes_anterior: "Mês anterior",
  "90d": "Últimos 90 dias",
  tudo: "Tudo",
};

function intervaloPeriodo(p: Periodo): { inicio: Date | null; fim: Date | null } {
  const hoje = new Date();
  if (p === "tudo") return { inicio: null, fim: null };
  if (p === "90d") {
    const i = new Date(hoje.getTime() - 90 * 86_400_000);
    return { inicio: i, fim: null };
  }
  const ref = new Date(hoje.getFullYear(), hoje.getMonth() + (p === "mes_anterior" ? -1 : 0), 1);
  const fim = new Date(ref.getFullYear(), ref.getMonth() + 1, 1);
  return { inicio: ref, fim: p === "mes_anterior" ? fim : null };
}

function nomeVeiculo(v: any) {
  return `${v?.prefixo_frota ?? v?.prefixo ?? "—"} · ${v?.placa ?? "sem placa"}`;
}

function csvEscape(v: unknown) {
  const s = v == null ? "" : String(v);
  return `"${s.replace(/"/g, '""')}"`;
}

function Aprovacoes() {
  const { data: profile } = useProfile();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [comentarios, setComentarios] = useState<Record<string, string>>({});
  const [aba, setAba] = useState<string | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>("mes");
  const [decisaoFiltro, setDecisaoFiltro] = useState<"TODAS" | "APROVADO" | "REPROVADO">("TODAS");
  const [aprovadorFiltro, setAprovadorFiltro] = useState<string>("TODOS");
  const [detalhe, setDetalhe] = useState<any | null>(null);

  const perfil = profile?.perfil;
  const podeDecidir =
    perfil === "gerente_comercial" || perfil === "diretoria" || perfil === "administrador";
  const podeEscolherAprovador = perfil === "administrador" || perfil === "diretoria";

  const SELECT_BASE =
    "id,nivel,decisao,justificativa,cliente_nome,preco_ata,custo_preparacao,preco_sugerido,valor_proposto,desconto_percentual,margem_valor,margem_percentual,solicitado_em,decidido_em,comentario_decisao,aprovador_id,solicitante_id,veiculo_id,veiculo:veiculos!aprovacoes_veiculo_id_fkey(id,prefixo_frota,prefixo,placa,modelo),solicitante:profiles!aprovacoes_solicitante_profiles_fkey(id,nome,nome_completo)";

  const q = useQuery({
    queryKey: ["aprovacoes", "pendentes"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("aprovacoes")
        .select(SELECT_BASE)
        .eq("decisao", "PENDENTE")
        .order("solicitado_em", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const { inicio, fim } = useMemo(() => intervaloPeriodo(periodo), [periodo]);

  const historicoQ = useQuery({
    queryKey: ["aprovacoes", "historico", periodo],
    queryFn: async () => {
      let query = supabase
        .from("aprovacoes")
        .select(SELECT_BASE)
        .neq("decisao", "PENDENTE")
        .order("decidido_em", { ascending: false })
        .limit(500);
      if (inicio) query = query.gte("decidido_em", inicio.toISOString());
      if (fim) query = query.lt("decidido_em", fim.toISOString());
      const { data, error } = await query;
      if (error) throw error;
      const rows = (data ?? []) as any[];

      // Sem foreign key nomeada para o aprovador: buscamos os nomes em profiles.
      const ids = [...new Set(rows.map((r) => r.aprovador_id).filter(Boolean))] as string[];
      let nomes: Record<string, string> = {};
      if (ids.length > 0) {
        const { data: perfis } = await supabase
          .from("profiles")
          .select("id,nome,nome_completo")
          .in("id", ids);
        nomes = Object.fromEntries(
          ((perfis ?? []) as any[]).map((p) => [p.id, p.nome_completo || p.nome || "—"]),
        );
      }
      return rows.map((r) => ({ ...r, aprovador_nome: nomes[r.aprovador_id] ?? "—" }));
    },
  });

  const decidir = useMutation({
    mutationFn: async (args: { id: string; decisao: "APROVADO" | "REPROVADO" }) => {
      const { error } = await supabase.rpc("decidir_aprovacao" as any, {
        p_aprovacao: args.id,
        p_decisao: args.decisao,
        p_comentario: (comentarios[args.id] ?? "").trim(),
      });
      if (error) throw error;
    },
    onSuccess: (_d, args) => {
      toast.success(args.decisao === "APROVADO" ? "Desconto aprovado." : "Desconto reprovado.");
      setComentarios((c) => ({ ...c, [args.id]: "" }));
      invalidarProcesso(qc);
      qc.invalidateQueries({ queryKey: ["aprovacoes"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Não foi possível registrar a decisão."),
  });

  const rows = q.data ?? [];
  const historicoTodos = historicoQ.data ?? [];

  const aprovadores = useMemo(() => {
    const m = new Map<string, string>();
    for (const h of historicoTodos) if (h.aprovador_id) m.set(h.aprovador_id, h.aprovador_nome);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [historicoTodos]);

  /** Escopo do usuário: gestores veem as próprias decisões; administrador vê todas. */
  const escopo = useMemo(() => {
    if (perfil === "administrador") return historicoTodos;
    if (perfil === "gerente_comercial" || perfil === "diretoria")
      return historicoTodos.filter((h) => h.aprovador_id === profile?.id);
    return historicoTodos;
  }, [historicoTodos, perfil, profile?.id]);

  const historico = useMemo(() => {
    let lista = perfil === "gerente_comercial" ? escopo : historicoTodos;
    if (podeEscolherAprovador && aprovadorFiltro !== "TODOS")
      lista = lista.filter((h) => h.aprovador_id === aprovadorFiltro);
    if (perfil === "diretoria" && aprovadorFiltro === "TODOS")
      lista = historicoTodos.filter((h) => h.aprovador_id === profile?.id);
    if (decisaoFiltro !== "TODAS") lista = lista.filter((h) => h.decisao === decisaoFiltro);
    return lista;
  }, [
    historicoTodos,
    escopo,
    perfil,
    podeEscolherAprovador,
    aprovadorFiltro,
    decisaoFiltro,
    profile?.id,
  ]);

  const kpis = useMemo(() => {
    const base = escopo;
    const aprovadas = base.filter((h) => h.decisao === "APROVADO");
    const reprovadas = base.filter((h) => h.decisao === "REPROVADO");
    const valor = aprovadas.reduce((s, a) => s + Number(a.valor_proposto ?? 0), 0);
    const desconto =
      aprovadas.length > 0
        ? aprovadas.reduce((s, a) => s + Number(a.desconto_percentual ?? 0), 0) / aprovadas.length
        : 0;
    const impacto = aprovadas.reduce(
      (s, a) => s + (Number(a.preco_sugerido ?? 0) - Number(a.valor_proposto ?? 0)),
      0,
    );
    return { aprovadas: aprovadas.length, reprovadas: reprovadas.length, valor, desconto, impacto };
  }, [escopo]);

  const abaAtual = aba ?? (rows.length > 0 ? "pendentes" : "historico");

  function exportarCsv() {
    const cab = [
      "Decidido em",
      "Veículo",
      "Cliente",
      "Nível",
      "Valor proposto",
      "Desconto %",
      "Impacto",
      "Decisão",
      "Aprovador",
      "Justificativa",
      "Comentário da decisão",
    ];
    const linhas = historico.map((h) => [
      formatDateTime(h.decidido_em),
      nomeVeiculo(h.veiculo),
      h.cliente_nome ?? "",
      h.nivel === "DIRETORIA" ? "Diretoria" : "Gerente Comercial",
      Number(h.valor_proposto ?? 0).toFixed(2).replace(".", ","),
      Number(h.desconto_percentual ?? 0).toFixed(2).replace(".", ","),
      (Number(h.preco_sugerido ?? 0) - Number(h.valor_proposto ?? 0)).toFixed(2).replace(".", ","),
      h.decisao === "APROVADO" ? "Aprovado" : "Reprovado",
      h.aprovador_nome ?? "",
      h.justificativa ?? "",
      h.comentario_decisao ?? "",
    ]);
    const csv = [cab, ...linhas].map((l) => l.map(csvEscape).join(";")).join("\r\n");
    const hoje = new Date();
    const nome = `aprovacoes-${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}.csv`;
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = nome;
    a.click();
    URL.revokeObjectURL(url);
  }

  const cartoes: CartaoItem[] = historico.map((h) => ({
    id: h.id,
    titulo: nomeVeiculo(h.veiculo),
    descricao: `${formatDateTime(h.decidido_em)} · ${h.cliente_nome ?? "cliente não informado"} · ${formatBRL(Number(h.valor_proposto ?? 0))}`,
    chips: (
      <>
        <Badge variant={h.decisao === "APROVADO" ? "aprovado" : "reprovado"}>
          {h.decisao === "APROVADO" ? "Aprovado" : "Reprovado"}
        </Badge>
        <Badge variant="outline">{Number(h.desconto_percentual ?? 0).toFixed(1)}%</Badge>
        <span className="text-xs text-muted-foreground">{h.aprovador_nome}</span>
      </>
    ),
    acao: (
      <Button variant="outline" onClick={() => setDetalhe(h)}>
        Ver detalhes
      </Button>
    ),
  }));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Aprovações de desconto"
        subtitle={`${rows.length} pendente(s) · ${escopo.length} decisão(ões) no período`}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        <Kpi rotulo="Aprovadas" valor={kpis.aprovadas} carregando={historicoQ.isLoading} tom="positivo" />
        <Kpi rotulo="Reprovadas" valor={kpis.reprovadas} carregando={historicoQ.isLoading} tom="critico" />
        <Kpi rotulo="Valor aprovado" valor={formatBRL(kpis.valor)} carregando={historicoQ.isLoading} />
        <Kpi
          rotulo="Desconto médio"
          valor={`${kpis.desconto.toFixed(1)}%`}
          carregando={historicoQ.isLoading}
        />
        <Kpi
          rotulo="Impacto do desconto"
          valor={formatBRL(kpis.impacto)}
          tom="atencao"
          carregando={historicoQ.isLoading}
          detalhe={PERIODO_LABEL[periodo]}
        />
      </div>

      <Tabs value={abaAtual} onValueChange={setAba}>
        <TabsList>
          <TabsTrigger value="pendentes">Pendentes ({rows.length})</TabsTrigger>
          <TabsTrigger value="historico">Histórico</TabsTrigger>
        </TabsList>

        <TabsContent value="pendentes" className="mt-4 space-y-4">
          {q.isLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-40 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : rows.length === 0 ? (
            <EstadoVazio mensagem="Nenhuma solicitação pendente no momento." />
          ) : (
            <ul className="space-y-4">
              {rows.map((a: any) => {
                const veic = a.veiculo;
                const negativo = Number(a.margem_valor ?? 0) < 0;
                const comentario = comentarios[a.id] ?? "";
                const ok = comentario.trim().length >= 3;
                return (
                  <li key={a.id}>
                    <Card className="p-4">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
                        <div className="min-w-0">
                          <button
                            className="truncate text-left text-base font-bold underline-offset-2 hover:underline"
                            onClick={() =>
                              navigate({
                                to: "/veiculos/$id" as never,
                                params: { id: a.veiculo_id } as never,
                              })
                            }
                          >
                            {nomeVeiculo(veic)}
                          </button>
                          <div className="truncate text-sm text-muted-foreground">
                            {veic?.modelo ?? "—"} · Cliente: {a.cliente_nome ?? "não informado"}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Solicitado por{" "}
                            {a.solicitante?.nome_completo ?? a.solicitante?.nome ?? "—"} em{" "}
                            {formatDateTime(a.solicitado_em)}
                          </div>
                        </div>
                        <Badge variant={a.nivel === "DIRETORIA" ? "destructive" : "secondary"}>
                          {a.nivel === "DIRETORIA" ? "Diretoria" : "Gerente Comercial"}
                        </Badge>
                      </div>

                      <div className="mt-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
                        <Cel label="Preço de ata" valor={formatBRL(Number(a.preco_ata ?? 0))} />
                        <Cel
                          label="Custo preparação"
                          valor={formatBRL(Number(a.custo_preparacao ?? 0))}
                        />
                        <Cel label="Preço sugerido" valor={formatBRL(Number(a.preco_sugerido ?? 0))} />
                        <Cel
                          label="Valor proposto"
                          valor={formatBRL(Number(a.valor_proposto ?? 0))}
                          forte
                        />
                        <Cel
                          label="Desconto"
                          valor={`${Number(a.desconto_percentual ?? 0).toFixed(2)}%`}
                        />
                        <Cel
                          label="Margem"
                          valor={`${formatBRL(Number(a.margem_valor ?? 0))} (${Number(a.margem_percentual ?? 0).toFixed(2)}%)`}
                          negativo={negativo}
                        />
                      </div>

                      <p className="mt-3 rounded-lg bg-muted p-3 text-sm">
                        <span className="font-bold">Justificativa: </span>
                        {a.justificativa ?? "—"}
                      </p>

                      {podeDecidir &&
                        (perfil === "administrador" || a.solicitante_id !== profile?.id ? (
                          <div className="mt-3 space-y-2">
                            <Textarea
                              rows={2}
                              maxLength={1000}
                              placeholder="Comentário da decisão (obrigatório)"
                              value={comentario}
                              onChange={(e) =>
                                setComentarios((c) => ({ ...c, [a.id]: e.target.value }))
                              }
                            />
                            <div className="flex flex-col gap-2 sm:flex-row">
                              <Button
                                className="h-12 w-full sm:w-auto"
                                disabled={!ok || decidir.isPending}
                                onClick={() => decidir.mutate({ id: a.id, decisao: "APROVADO" })}
                              >
                                Aprovar
                              </Button>
                              <Button
                                variant="destructive"
                                className="h-12 w-full sm:w-auto"
                                disabled={!ok || decidir.isPending}
                                onClick={() => decidir.mutate({ id: a.id, decisao: "REPROVADO" })}
                              >
                                Reprovar
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="mt-3 rounded-lg border border-status-aguardando/30 bg-status-aguardando/10 p-3 text-sm font-medium text-status-aguardando">
                            Aguardando decisão de outro aprovador.
                          </div>
                        ))}
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="historico" className="mt-4 space-y-4">
          <BarraFiltros>
            <Select value={periodo} onValueChange={(v) => setPeriodo(v as Periodo)}>
              <SelectTrigger aria-label="Período">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(PERIODO_LABEL) as Periodo[]).map((p) => (
                  <SelectItem key={p} value={p}>
                    {PERIODO_LABEL[p]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={decisaoFiltro} onValueChange={(v) => setDecisaoFiltro(v as any)}>
              <SelectTrigger aria-label="Decisão">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="TODAS">Todas</SelectItem>
                <SelectItem value="APROVADO">Aprovadas</SelectItem>
                <SelectItem value="REPROVADO">Reprovadas</SelectItem>
              </SelectContent>
            </Select>

            {podeEscolherAprovador && (
              <Select value={aprovadorFiltro} onValueChange={setAprovadorFiltro}>
                <SelectTrigger aria-label="Aprovador">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="TODOS">
                    {perfil === "diretoria" ? "Minhas decisões" : "Todos os aprovadores"}
                  </SelectItem>
                  {aprovadores.map(([id, nome]) => (
                    <SelectItem key={id} value={id}>
                      {nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}

            <Button variant="outline" onClick={exportarCsv} disabled={historico.length === 0}>
              Exportar CSV
            </Button>
          </BarraFiltros>

          {historicoQ.isLoading ? (
            <CarregandoBloco />
          ) : historico.length === 0 ? (
            <EstadoVazio mensagem="Nenhuma decisão no período selecionado." />
          ) : (
            <TabelaResponsiva
              cabecalho={[
                "Decidido em",
                "Veículo",
                "Cliente",
                "Nível",
                "Valor proposto",
                "Desconto",
                "Impacto",
                "Decisão",
                "Aprovador",
                "",
              ]}
              cartoes={cartoes}
            >
              {historico.map((h) => (
                <Linha key={h.id}>
                  <td className="whitespace-nowrap">{formatDateTime(h.decidido_em)}</td>
                  <td className="font-medium">{nomeVeiculo(h.veiculo)}</td>
                  <td>{h.cliente_nome ?? "—"}</td>
                  <td>{h.nivel === "DIRETORIA" ? "Diretoria" : "Gerente Comercial"}</td>
                  <td className="tabular-nums">{formatBRL(Number(h.valor_proposto ?? 0))}</td>
                  <td className="tabular-nums">
                    {Number(h.desconto_percentual ?? 0).toFixed(2)}%
                  </td>
                  <td className="tabular-nums">
                    {formatBRL(Number(h.preco_sugerido ?? 0) - Number(h.valor_proposto ?? 0))}
                  </td>
                  <td>
                    <Badge variant={h.decisao === "APROVADO" ? "aprovado" : "reprovado"}>
                      {h.decisao === "APROVADO" ? "Aprovado" : "Reprovado"}
                    </Badge>
                  </td>
                  <td>{h.aprovador_nome}</td>
                  <td>
                    <Button variant="ghost" size="sm" onClick={() => setDetalhe(h)}>
                      Detalhes
                    </Button>
                  </td>
                </Linha>
              ))}
            </TabelaResponsiva>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={detalhe != null} onOpenChange={(o) => !o && setDetalhe(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{detalhe ? nomeVeiculo(detalhe.veiculo) : ""}</DialogTitle>
            <DialogDescription>
              {detalhe
                ? `${detalhe.decisao === "APROVADO" ? "Aprovado" : "Reprovado"} por ${detalhe.aprovador_nome} em ${formatDateTime(detalhe.decidido_em)}`
                : ""}
            </DialogDescription>
          </DialogHeader>
          {detalhe && (
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-4">
                <Cel label="Preço de ata" valor={formatBRL(Number(detalhe.preco_ata ?? 0))} />
                <Cel
                  label="Custo preparação"
                  valor={formatBRL(Number(detalhe.custo_preparacao ?? 0))}
                />
                <Cel label="Preço sugerido" valor={formatBRL(Number(detalhe.preco_sugerido ?? 0))} />
                <Cel
                  label="Margem"
                  valor={`${formatBRL(Number(detalhe.margem_valor ?? 0))} (${Number(detalhe.margem_percentual ?? 0).toFixed(2)}%)`}
                  negativo={Number(detalhe.margem_valor ?? 0) < 0}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg bg-muted p-3 text-sm">
                  <p className="mb-1 text-[11px] font-bold uppercase text-muted-foreground">
                    Justificativa do solicitante
                  </p>
                  {detalhe.justificativa ?? "—"}
                </div>
                <div className="rounded-lg bg-muted p-3 text-sm">
                  <p className="mb-1 text-[11px] font-bold uppercase text-muted-foreground">
                    Comentário do aprovador
                  </p>
                  {detalhe.comentario_decisao ?? "—"}
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Cel({
  label,
  valor,
  forte,
  negativo,
}: {
  label: string;
  valor: string;
  forte?: boolean;
  negativo?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border border-border p-2",
        forte && "border-primary bg-primary/5",
        negativo && "border-destructive bg-destructive/10",
      )}
    >
      <div className="text-[11px] font-bold uppercase text-muted-foreground">{label}</div>
      <div className={cn("text-sm font-bold tabular-nums", negativo && "text-destructive")}>{valor}</div>
    </div>
  );
}
