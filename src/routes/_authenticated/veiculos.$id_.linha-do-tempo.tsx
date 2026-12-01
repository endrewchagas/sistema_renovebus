import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { formatBRL, formatDate, formatDateTime } from "@/lib/format";
import { ETAPAS, etapaPorTipoChamado } from "@/lib/etapas";
import { CHAMADO_STATUS_LABEL } from "@/lib/trilhas";
import { SEMAFORO_BADGE, semaforoEtapa, SEMAFORO_ETAPA_LABEL } from "@/lib/sla";
import { ACAO_LABEL } from "@/lib/auditoria-labels";

export const Route = createFileRoute("/_authenticated/veiculos/$id_/linha-do-tempo")({
  head: () => ({
    meta: [
      { title: "Linha do tempo do veículo — Workflow de Vendas" },
      {
        name: "description",
        content:
          "As 9 etapas do veículo com área responsável, data, registro-resumo, situação e etapas fora do prazo.",
      },
      { property: "og:title", content: "Linha do tempo do veículo" },
      { property: "og:description", content: "Histórico das 9 etapas do processo de venda da unidade." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LinhaDoTempoVeiculo,
});

function LinhaDoTempoVeiculo() {
  const { id } = Route.useParams();

  const q = useQuery({
    queryKey: ["veiculo", id, "linha-do-tempo"],
    queryFn: async () => {
      const [{ data: veiculo }, { data: ov }] = await Promise.all([
        supabase
          .from("veiculos")
          .select("id,prefixo_frota,prefixo,placa,modelo,marca,status_veiculo,created_at")
          .eq("id", id)
          .maybeSingle(),
        supabase
          .from("oportunidade_veiculos")
          .select("oportunidade_id")
          .eq("veiculo_id", id)
          .limit(1)
          .maybeSingle(),
      ]);
      const oportunidadeId = ov?.oportunidade_id ?? null;

      const colunas = "id,codigo,tipo,status,aberto_em,prazo_sla,concluido_em,observacoes";
      const [doVeiculo, daOportunidade, eventos, auditoria, prep, receb] = await Promise.all([
        supabase.from("chamados").select(colunas).eq("veiculo_id", id),
        oportunidadeId
          ? supabase.from("chamados").select(colunas).eq("oportunidade_id", oportunidadeId)
          : Promise.resolve({ data: [] as any[] }),
        supabase
          .from("venda_eventos")
          .select("id,tipo,de_status,para_status,campo_alterado,valor_anterior,valor_novo,comentario,created_at")
          .eq("veiculo_id", id)
          .order("created_at", { ascending: true }),
        supabase
          .from("historico_auditoria")
          .select("id,acao,campo_alterado,valor_anterior,valor_novo,criado_em")
          .eq("entidade_tipo", "veiculo")
          .eq("entidade_id", id)
          .order("criado_em", { ascending: true }),
        supabase
          .from("chamado_preparacao_info")
          .select("data_prevista_entrega,data_conclusao_real,chamados!inner(veiculo_id)")
          .eq("chamados.veiculo_id", id)
          .maybeSingle(),
        oportunidadeId
          ? supabase
              .from("recebimentos")
              .select("id,tipo,valor,data_recebimento,forma_recebimento")
              .eq("oportunidade_id", oportunidadeId)
              .order("data_recebimento", { ascending: true })
          : supabase
              .from("recebimentos")
              .select("id,tipo,valor,data_recebimento,forma_recebimento")
              .eq("veiculo_id", id)
              .order("data_recebimento", { ascending: true }),
      ]);

      const mapa = new Map<string, any>();
      [...((doVeiculo.data ?? []) as any[]), ...((daOportunidade.data ?? []) as any[])].forEach((c) =>
        mapa.set(c.id, c),
      );

      const { data: orc } = await supabase
        .from("orcamentos")
        .select("id,responsavel_id,concluido_em,valor_total")
        .eq("veiculo_id", id)
        .eq("status", "CONCLUIDO")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      let precificador: string | null = null;
      if (orc?.responsavel_id) {
        const { data: pf } = await supabase.from("profiles").select("nome").eq("id", orc.responsavel_id).maybeSingle();
        precificador = pf?.nome ?? null;
      }

      return {
        veiculo,
        oportunidadeId,
        orcamento: orc ? { ...orc, precificador } : null,
        chamados: Array.from(mapa.values()),
        eventos: eventos.data ?? [],
        auditoria: auditoria.data ?? [],
        prep: prep.data ?? null,
        recebimentos: receb.data ?? [],
      };
    },
  });

  if (q.isLoading) {
    return (
      <div className="space-y-4 p-4 sm:p-6">
        <PageHeader title="Linha do tempo" back />
        <Skeleton className="h-96" />
      </div>
    );
  }

  const v: any = q.data?.veiculo;
  if (!v) {
    return (
      <div className="p-4 sm:p-6">
        <PageHeader title="Veículo não encontrado" back />
      </div>
    );
  }

  const chamados = q.data?.chamados ?? [];
  const eventos = q.data?.eventos ?? [];
  const auditoria = q.data?.auditoria ?? [];
  const recebimentos = q.data?.recebimentos ?? [];
  const prep: any = q.data?.prep;
  const orcamento: any = q.data?.orcamento;

  const chamadoDe = (tipo: string | null) =>
    tipo ? chamados.find((c: any) => c.tipo === tipo && c.status !== "CANCELADO") : undefined;

  const etapas = ETAPAS.map((e) => {
    const c: any = chamadoDe(e.tipoChamado);
    const semaforo = e.chave === "analise_preco" ? "verde" : semaforoEtapa(c?.status, c?.prazo_sla);
    const resumo =
      e.chave === "analise_preco"
        ? `Veículo cadastrado em ${formatDate(v.created_at)}`
        : c
          ? c.observacoes || `${CHAMADO_STATUS_LABEL[c.status] ?? c.status} · ${c.codigo}`
          : "Etapa ainda não acionada";
    const foraPrazo =
      !!c && c.status !== "CONCLUIDO" && c.status !== "CANCELADO" && !!c.prazo_sla &&
      new Date(c.prazo_sla).getTime() < Date.now();
    const extra =
      e.chave === "orcamento" && orcamento?.precificador
        ? `Precificado por ${orcamento.precificador}${orcamento.concluido_em ? ` em ${formatDate(orcamento.concluido_em)}` : ""}`
        : null;
    return { etapa: e, chamado: c, semaforo, resumo, foraPrazo, extra };
  });

  const concluidas = etapas.filter(
    (x) => x.etapa.chave === "analise_preco" || x.chamado?.status === "CONCLUIDO",
  ).length;
  const foraPrazo = etapas.filter((x) => x.foraPrazo);

  const inicio = new Date(v.created_at).getTime();
  const ultimaConclusao = etapas
    .map((x) => x.chamado?.concluido_em)
    .filter(Boolean)
    .map((d: string) => new Date(d).getTime());
  const fim = v.status_veiculo === "ENTREGUE" && ultimaConclusao.length ? Math.max(...ultimaConclusao) : Date.now();
  const cicloDias = Math.max(0, Math.round((fim - inicio) / 86_400_000));

  const registros = [
    ...chamados.flatMap((c: any) => {
      const rot = etapaPorTipoChamado(c.tipo)?.rotulo ?? c.tipo;
      const itens = [
        { data: c.aberto_em, titulo: `${rot} — chamado aberto`, detalhe: c.codigo, id: `${c.id}-a` },
      ];
      if (c.concluido_em)
        itens.push({
          data: c.concluido_em,
          titulo: `${rot} — concluída`,
          detalhe: c.codigo,
          id: `${c.id}-c`,
        });
      return itens;
    }),
    ...recebimentos.map((r: any) => ({
      data: r.data_recebimento,
      titulo: r.tipo === "SINAL" ? "Sinal recebido" : "Quitação confirmada",
      detalhe: `${formatBRL(r.valor)}${r.forma_recebimento ? ` · ${r.forma_recebimento}` : ""}`,
      id: r.id,
    })),
    ...eventos.map((e: any) => ({
      data: e.created_at,
      titulo:
        e.tipo === "status"
          ? `Status: ${e.valor_anterior ?? e.de_status ?? "—"} → ${e.valor_novo ?? e.para_status ?? "—"}`
          : (ACAO_LABEL[e.tipo] ?? e.tipo),
      detalhe: e.comentario ?? e.campo_alterado ?? "",
      id: e.id,
    })),
    ...auditoria.map((a: any) => ({
      data: a.criado_em,
      titulo: ACAO_LABEL[a.acao] ?? a.acao,
      detalhe: [a.campo_alterado, a.valor_anterior && `de ${a.valor_anterior}`, a.valor_novo && `para ${a.valor_novo}`]
        .filter(Boolean)
        .join(" "),
      id: a.id,
    })),
  ].sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <PageHeader
        title="Linha do tempo do veículo"
        subtitle={`${v.prefixo_frota ?? v.prefixo ?? "Sem prefixo"} · ${v.placa ?? "Sem placa"} · ${[v.marca, v.modelo].filter(Boolean).join(" ") || "Sem modelo"}`}
        back
        fallbackTo="/veiculos"
      />

      <Card className="p-4">
        <h2 className="mb-3 text-base font-bold">As 9 etapas desta unidade</h2>
        <ol className="space-y-2">
          {etapas.map(({ etapa, chamado, semaforo, resumo, extra }) => (
            <li key={etapa.chave} className="rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-sm font-bold">
                  {etapa.numeroRotulo ?? etapa.numero}. {etapa.rotulo}
                  <span className="ml-2 text-xs font-medium uppercase text-muted-foreground">
                    {etapa.escopo === "OPORTUNIDADE" ? "lote" : "unidade"} · {etapa.area.replaceAll("_", " ")}
                  </span>
                </div>
                <span
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold ${SEMAFORO_BADGE[semaforo as keyof typeof SEMAFORO_BADGE]}`}
                >
                  {SEMAFORO_ETAPA_LABEL[semaforo as keyof typeof SEMAFORO_ETAPA_LABEL]}
                </span>
              </div>
              <div className="mt-1 text-sm text-muted-foreground">{resumo}</div>
              {extra && <div className="mt-1 text-xs font-semibold text-foreground">{extra}</div>}
              <div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">
                <span>Abertura: {chamado ? formatDateTime(chamado.aberto_em) : "—"}</span>
                <span>Conclusão: {chamado?.concluido_em ? formatDateTime(chamado.concluido_em) : "—"}</span>
                {chamado && (
                  <Link
                    to={"/chamados/$id" as never}
                    params={{ id: chamado.id } as never}
                    className="font-semibold text-primary hover:underline"
                  >
                    Abrir chamado
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-4 grid gap-3 rounded-lg bg-muted p-3 text-sm sm:grid-cols-4">
          <Rodape label="Etapas concluídas" valor={`${concluidas} de 9`} />
          <Rodape label="Ciclo" valor={`${cicloDias} dia(s)`} />
          <Rodape
            label="Prev. de entrega"
            valor={prep?.data_prevista_entrega ? formatDate(prep.data_prevista_entrega) : "—"}
          />
          <Rodape
            label="Etapas fora do prazo"
            valor={foraPrazo.length ? foraPrazo.map((x) => x.etapa.rotulo).join(", ") : "Nenhuma"}
          />
        </div>
      </Card>

      <Card className="p-4">
        <h2 className="mb-3 text-base font-bold">Registros ({registros.length})</h2>
        {registros.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum registro para este veículo.</p>
        ) : (
          <ul className="space-y-2">
            {registros.map((r) => (
              <li key={r.id} className="flex gap-3 border-l-2 border-border pl-3">
                <div className="w-36 shrink-0 text-xs tabular-nums text-muted-foreground">
                  {formatDateTime(r.data)}
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold">{r.titulo}</div>
                  {r.detalhe && <div className="text-xs text-muted-foreground">{r.detalhe}</div>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Button asChild variant="outline" className="h-12">
        <Link to={"/veiculos/$id" as never} params={{ id } as never}>
          Voltar à ficha do veículo
        </Link>
      </Button>
    </div>
  );
}

function Rodape({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <div className="text-xs font-bold uppercase text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-sm font-semibold">{valor}</div>
    </div>
  );
}
