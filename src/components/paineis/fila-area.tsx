import { useMemo } from "react";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import {
  Kpi,
  KpiGrid,
  Secao,
  EstadoVazio,
  CarregandoBloco,
  Linha,
  TabelaResponsiva,
} from "@/components/painel-ui";
import { formatBRL, formatDate, diasDesde } from "@/lib/format";
import { SEMAFORO_BADGE, semaforoSla, textoSla } from "@/lib/sla";
import { rotuloTipoChamado } from "@/lib/etapas";
import { CHAMADO_STATUS_LABEL } from "@/lib/trilhas";
import { cn } from "@/lib/utils";

const ABERTOS = ["ABERTO", "EM_ANDAMENTO", "PENDENTE_TERCEIRO"] as const;

const CONFIG: Record<
  string,
  { titulo: string; subtitulo: string; tipos: string[]; colunaExtra: string }
> = {
  manutencao: {
    titulo: "Fila da Manutenção",
    subtitulo: "Orçamentos a elaborar, retiradas de embarcados e preparações a executar",
    tipos: ["ORCAMENTO", "ORCAMENTO_REVISAO", "RETIRADA_EMBARCADOS", "PREPARACAO"],
    colunaExtra: "Data prevista",
  },
  documentacao: {
    titulo: "Fila da Documentação",
    subtitulo: "Regularização documental por veículo",
    tipos: ["DOCUMENTACAO"],
    colunaExtra: "Itens concluídos",
  },
  multas: {
    titulo: "Fila de Multas e Débitos",
    subtitulo: "Débitos a quitar e bloqueios a resolver",
    tipos: ["MULTAS_DEBITOS"],
    colunaExtra: "Débitos",
  },
  financeiro: {
    titulo: "Fila do Financeiro",
    subtitulo: "Confirmação de sinal e quitação por oportunidade",
    tipos: ["FINANCEIRO"],
    colunaExtra: "Recebido",
  },
};

type EtapaConcluida = { id: string; tipo: string; concluido_em: string };
type GrupoConcluido = {
  chave: string;
  veiculoId: string | null;
  rotulo: string;
  etapas: EtapaConcluida[];
  ultima: string;
  ultimoChamadoId: string;
};

function nomeVeiculo(v: any): string {
  if (!v) return "—";
  return `${v.prefixo_frota || v.prefixo || "—"} · ${v.placa || "s/placa"}`;
}

/** Data curta DD/MM para os chips de etapa. */
function diaMes(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Tela de trabalho das áreas técnicas: a fila do que depende delas. */
export function PainelFilaArea() {
  const { area } = useParams({ strict: false }) as { area?: string };
  const navigate = useNavigate();
  const cfg = CONFIG[area ?? ""] ?? CONFIG.manutencao;

  const chamados = useQuery({
    queryKey: ["fila-area", area],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chamados")
        .select(
          "id,codigo,tipo,status,aberto_em,prazo_sla,concluido_em,oportunidade_id,oportunidade:oportunidades(id,codigo),veiculo:veiculos!chamados_veiculo_id_fkey(id,prefixo_frota,prefixo,placa,modelo,filial)",
        )
        .in("tipo", cfg.tipos as any)
        .order("prazo_sla", { ascending: true })
        // LIMITAÇÃO CONHECIDA: traz abertos e concluídos juntos, com filtragem no
        // cliente. Acima de 400 chamados por área, os concluídos podem ser truncados
        // e o card "Concluídos (7 dias)" subnotifica. Tratar futuramente com
        // paginação ou consultas separadas por status.
        .limit(400);
      if (error) throw error;
      return data ?? [];
    },
  });

  const ids = useMemo(() => ((chamados.data ?? []) as any[]).map((c) => c.id), [chamados.data]);
  /** Chave estável derivada do conteúdo da lista, não do seu tamanho. */
  const idsChave = useMemo(() => [...ids].sort().join(","), [ids]);

  const extras = useQuery({
    enabled: ids.length > 0,
    queryKey: ["fila-area", area, "extras", idsChave],

    queryFn: async (): Promise<Record<string, string>> => {
      const mapa: Record<string, string> = {};
      if (area === "manutencao") {
        const { data } = await supabase
          .from("chamado_preparacao_info")
          .select("chamado_id,data_prevista_entrega")
          .in("chamado_id", ids);
        (data ?? []).forEach((r: any) => {
          mapa[r.chamado_id] = formatDate(r.data_prevista_entrega);
        });
      } else if (area === "documentacao") {
        const { data } = await supabase
          .from("documentacao_itens")
          .select("chamado_id,status")
          .in("chamado_id", ids);
        const agg: Record<string, { ok: number; total: number }> = {};
        (data ?? []).forEach((r: any) => {
          const g = (agg[r.chamado_id] ??= { ok: 0, total: 0 });
          g.total += 1;
          if (r.status === "CONCLUIDO") g.ok += 1;
        });
        Object.entries(agg).forEach(([k, v]) => (mapa[k] = `${v.ok}/${v.total}`));
      } else if (area === "multas") {
        const { data } = await supabase
          .from("debitos_itens")
          .select("chamado_id,valor,status")
          .in("chamado_id", ids);
        const agg: Record<string, { aberto: number }> = {};
        (data ?? []).forEach((r: any) => {
          const g = (agg[r.chamado_id] ??= { aberto: 0 });
          if (r.status !== "CONCLUIDO") g.aberto += Number(r.valor ?? 0);
        });
        Object.entries(agg).forEach(([k, v]) => (mapa[k] = `${formatBRL(v.aberto)} em aberto`));
      } else if (area === "financeiro") {
        const { data } = await supabase.from("recebimentos").select("chamado_id,valor,tipo").in("chamado_id", ids);
        const agg: Record<string, { valor: number; quitado: boolean }> = {};
        (data ?? []).forEach((r: any) => {
          const g = (agg[r.chamado_id] ??= { valor: 0, quitado: false });
          g.valor += Number(r.valor ?? 0);
          if (r.tipo === "QUITACAO") g.quitado = true;
        });
        Object.entries(agg).forEach(
          ([k, v]) => (mapa[k] = `${formatBRL(v.valor)}${v.quitado ? " · quitado" : " · sinal"}`),
        );
      }
      return mapa;
    },
  });

  const abertos = ((chamados.data ?? []) as any[]).filter((c) =>
    (ABERTOS as readonly string[]).includes(c.status),
  );
  const vencidos = abertos.filter((c) => semaforoSla(c.prazo_sla, c.status) === "vermelho");
  const venceHoje = abertos.filter((c) => semaforoSla(c.prazo_sla, c.status) === "amarelo");
  const concluidos7d = ((chamados.data ?? []) as any[]).filter(
    (c) => c.status === "CONCLUIDO" && c.concluido_em && diasDesde(c.concluido_em) <= 7,
  );

  /** Uma linha por veículo (ou por oportunidade, quando o chamado não tem veículo). */
  const gruposConcluidos = useMemo(() => {
    const mapa = new Map<string, GrupoConcluido>();
    concluidos7d.forEach((c: any) => {
      const chaveVeiculo = c.veiculo?.id ? `v:${c.veiculo.id}` : null;
      const chave = chaveVeiculo ?? (c.oportunidade_id ? `o:${c.oportunidade_id}` : `c:${c.id}`);
      const g =
        mapa.get(chave) ??
        ({
          chave,
          veiculoId: c.veiculo?.id ?? null,
          rotulo: c.veiculo
            ? nomeVeiculo(c.veiculo)
            : (c.oportunidade?.codigo ?? c.oportunidade_id ?? c.codigo ?? "—"),
          etapas: [],
          ultima: c.concluido_em,
          ultimoChamadoId: c.id,
        } as GrupoConcluido);
      g.etapas.push({ id: c.id, tipo: c.tipo, concluido_em: c.concluido_em });
      if (new Date(c.concluido_em) >= new Date(g.ultima)) {
        g.ultima = c.concluido_em;
        g.ultimoChamadoId = c.id;
      }
      mapa.set(chave, g);
    });
    const lista = Array.from(mapa.values());
    lista.forEach((g) =>
      g.etapas.sort((a, b) => new Date(a.concluido_em).getTime() - new Date(b.concluido_em).getTime()),
    );
    lista.sort((a, b) => new Date(b.ultima).getTime() - new Date(a.ultima).getTime());
    return lista;
  }, [chamados.data]);

  const abrirGrupo = (g: GrupoConcluido) => {
    if (g.veiculoId) {
      navigate({ to: "/veiculos/$id/linha-do-tempo" as never, params: { id: g.veiculoId } as never });
    } else {
      navigate({ to: "/chamados/$id" as never, params: { id: g.ultimoChamadoId } as never });
    }
  };

  const chipsEtapas = (g: GrupoConcluido) => (
    <>
      {g.etapas.map((e) => (
        <button
          key={e.id}
          type="button"
          onClick={() => navigate({ to: "/chamados/$id" as never, params: { id: e.id } as never })}
          className="rounded-md border border-border bg-muted px-2 py-1 text-xs font-semibold text-foreground"
        >
          {rotuloTipoChamado(e.tipo)} · {diaMes(e.concluido_em)}
        </button>
      ))}
    </>
  );

  return (
    <div className="space-y-6">
      <PageHeader title={cfg.titulo} subtitle={cfg.subtitulo} />

      <KpiGrid>
        <Kpi rotulo="Na fila" valor={abertos.length} carregando={chamados.isLoading} />
        <Kpi
          rotulo="Fora do prazo"
          valor={vencidos.length}
          tom={vencidos.length > 0 ? "critico" : "positivo"}
          carregando={chamados.isLoading}
        />
        <Kpi
          rotulo="Vencem em 24h"
          valor={venceHoje.length}
          tom={venceHoje.length > 0 ? "atencao" : "neutro"}
          carregando={chamados.isLoading}
        />
        <Kpi
          rotulo="Concluídos (7 dias)"
          valor={concluidos7d.length}
          tom="positivo"
          carregando={chamados.isLoading}
        />
      </KpiGrid>

      <Secao titulo="Aguardando a minha área" descricao="Ordenado pelo prazo mais crítico">
        {chamados.isLoading ? (
          <CarregandoBloco />
        ) : abertos.length === 0 ? (
          <EstadoVazio mensagem="Nenhum chamado aguardando a sua área." />
        ) : (
          <TabelaResponsiva
            cabecalho={["Veículo", "Etapa", "Situação", cfg.colunaExtra, "Aberto há", "Prazo", ""]}
            cartoes={abertos.map((c: any) => {
              const sem = semaforoSla(c.prazo_sla, c.status);
              return {
                id: c.id,
                titulo: nomeVeiculo(c.veiculo),
                descricao: `${rotuloTipoChamado(c.tipo)} · ${CHAMADO_STATUS_LABEL[c.status] ?? c.status} · ${cfg.colunaExtra}: ${extras.data?.[c.id] ?? "—"}`,
                chips: (
                  <>
                    <span className={cn("rounded-md px-2 py-1 text-xs font-semibold", SEMAFORO_BADGE[sem])}>
                      {textoSla(c.prazo_sla, c.status)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Aberto há {diasDesde(c.aberto_em)} dia(s)
                    </span>
                  </>
                ),
                acao: (
                  <Button
                    size="sm"
                    onClick={() => navigate({ to: "/chamados/$id" as never, params: { id: c.id } as never })}
                  >
                    Executar
                  </Button>
                ),
              };
            })}
          >
            {abertos.map((c: any) => {
              const sem = semaforoSla(c.prazo_sla, c.status);
              return (
                <Linha key={c.id}>
                  <td className="px-3 py-2 font-bold tabular">{nomeVeiculo(c.veiculo)}</td>
                  <td className="px-3 py-2">{rotuloTipoChamado(c.tipo)}</td>
                  <td className="px-3 py-2">{CHAMADO_STATUS_LABEL[c.status] ?? c.status}</td>
                  <td className="px-3 py-2 tabular">{extras.data?.[c.id] ?? "—"}</td>
                  <td className="px-3 py-2 tabular">{diasDesde(c.aberto_em)} dia(s)</td>
                  <td className="px-3 py-2">
                    <span className={cn("rounded-md px-2 py-1 text-xs font-semibold", SEMAFORO_BADGE[sem])}>
                      {textoSla(c.prazo_sla, c.status)}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button
                      size="sm"
                      onClick={() => navigate({ to: "/chamados/$id" as never, params: { id: c.id } as never })}
                    >
                      Executar
                    </Button>
                  </td>
                </Linha>
              );
            })}
          </TabelaResponsiva>
        )}
      </Secao>

      <Secao titulo="Concluídos recentemente" descricao="Últimos 7 dias, agrupado por veículo">
        {gruposConcluidos.length === 0 ? (
          <EstadoVazio mensagem="Nenhuma conclusão registrada nos últimos 7 dias." />
        ) : (
          <TabelaResponsiva
            cabecalho={["Veículo", "Etapas concluídas", "Última conclusão", ""]}
            cartoes={gruposConcluidos.map((g) => ({
              id: g.chave,
              titulo: g.rotulo,
              descricao: `Última conclusão em ${formatDate(g.ultima)}`,
              chips: chipsEtapas(g),
              acao: (
                <Button size="sm" variant="outline" onClick={() => abrirGrupo(g)}>
                  Ver
                </Button>
              ),
            }))}
          >
            {gruposConcluidos.map((g) => (
              <Linha key={g.chave}>
                <td className="px-3 py-2 font-bold tabular">{g.rotulo}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1">{chipsEtapas(g)}</div>
                </td>
                <td className="px-3 py-2 tabular">{formatDate(g.ultima)}</td>
                <td className="px-3 py-2 text-right">
                  <Button size="sm" variant="outline" onClick={() => abrirGrupo(g)}>
                    Ver
                  </Button>
                </td>
              </Linha>
            ))}
          </TabelaResponsiva>
        )}
      </Secao>
    </div>
  );
}
