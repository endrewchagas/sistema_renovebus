import { useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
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
import { formatBRL, diasDesde } from "@/lib/format";
import { SEMAFORO_BADGE } from "@/lib/sla";
import { diasRestantes } from "@/lib/transferencia";
import { cn } from "@/lib/utils";

function inicioDoMes(offset: number): Date {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + offset, 1);
}

/** Data local em YYYY-MM-DD, para comparar com colunas do tipo date. */
function dataISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

interface Consolidado {
  entregas: number;
  receita: number;
  ticket: number;
  ciclo: number;
}

function consolidar(rows: any[]): Consolidado {
  const entregas = rows.length;
  const receita = rows.reduce((s, v) => s + Number(v.valor_de_venda ?? 0), 0);
  const ciclos = rows
    .map((v) => (new Date(v.data_entrega).getTime() - new Date(v.created_at).getTime()) / 86_400_000)
    .filter((n) => Number.isFinite(n) && n >= 0);
  return {
    entregas,
    receita,
    ticket: entregas ? receita / entregas : 0,
    ciclo: ciclos.length ? ciclos.reduce((a, b) => a + b, 0) / ciclos.length : 0,
  };
}

/** Tela de trabalho da diretoria: decisões de alçada e leitura do mês. */
export function PainelExecutivo() {
  const navigate = useNavigate();

  const aprovacoes = useQuery({
    queryKey: ["executivo", "aprovacoes"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("aprovacoes")
        .select("id,nivel,solicitado_em,cliente_nome,valor_proposto,desconto_percentual,margem_percentual,margem_valor")
        .eq("decisao", "PENDENTE")
        .eq("nivel", "DIRETORIA")
        .order("solicitado_em", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const entregues = useQuery({
    queryKey: ["executivo", "entregues"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chamado_entrega_info")
        .select("veiculo_id,data_entrega,veiculos!inner(id,created_at)")
        .not("data_entrega", "is", null)
        .gte("data_entrega", dataISO(inicioDoMes(-1)))
        .limit(1000);
      if (error) throw error;
      const linhas = data ?? [];
      // Valores financeiros vêm da visão segura (nulos para perfis sem permissão).
      const ids = Array.from(new Set(linhas.map((r: any) => r.veiculo_id).filter(Boolean)));
      let fin = new Map<string, any>();
      if (ids.length) {
        const { data: fv } = await supabase
          .from("veiculos_seg")
          .select("id,valor_de_venda,desconto_pct")
          .in("id", ids as string[]);
        fin = new Map((fv ?? []).map((f: any) => [f.id, f]));
      }
      return linhas.map((r: any) => ({
        id: r.veiculo_id,
        data_entrega: r.data_entrega,
        created_at: r.veiculos?.created_at,
        valor_de_venda: fin.get(r.veiculo_id)?.valor_de_venda ?? null,
        desconto_pct: fin.get(r.veiculo_id)?.desconto_pct ?? null,
      }));
    },
  });

  const emProcesso = useQuery({
    queryKey: ["executivo", "em-processo"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("veiculos")
        .select("id", { count: "exact", head: true })
        .not("status_veiculo", "in", "(DISPONIVEL,ENTREGUE,CANCELADO)");
      if (error) throw error;
      return count ?? 0;
    },
  });

  const transferencias = useQuery({
    queryKey: ["executivo", "transferencias"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chamado_transferencia_info")
        .select("chamado_id,prazo_limite,situacao")
        .neq("situacao", "TRANSFERIDO");
      if (error) return [];
      return data ?? [];
    },
  });

  const { mesAtual, mesAnterior } = useMemo(() => {
    const iniAtual = dataISO(inicioDoMes(0));
    const rows = (entregues.data ?? []) as any[];
    const atual = rows.filter((v) => String(v.data_entrega) >= iniAtual);
    const anterior = rows.filter((v) => String(v.data_entrega) < iniAtual);
    return { mesAtual: consolidar(atual), mesAnterior: consolidar(anterior) };
  }, [entregues.data]);

  const vencidas = ((transferencias.data ?? []) as any[]).filter((t) => {
    const d = diasRestantes(t.prazo_limite);
    return d !== null && d < 0;
  }).length;

  const pendentes = aprovacoes.data ?? [];

  const linhas: { indicador: string; atual: string; anterior: string; leitura: string }[] = [
    {
      indicador: "Veículos entregues",
      atual: String(mesAtual.entregas),
      anterior: String(mesAnterior.entregas),
      leitura: mesAtual.entregas >= mesAnterior.entregas ? "Volume estável ou em alta" : "Volume abaixo do mês anterior",
    },
    {
      indicador: "Receita de venda",
      atual: formatBRL(mesAtual.receita),
      anterior: formatBRL(mesAnterior.receita),
      leitura: mesAtual.receita >= mesAnterior.receita ? "Receita acompanhando o volume" : "Receita menor que o mês anterior",
    },
    {
      indicador: "Ticket médio",
      atual: formatBRL(mesAtual.ticket),
      anterior: formatBRL(mesAnterior.ticket),
      leitura: mesAtual.ticket >= mesAnterior.ticket ? "Preço médio preservado" : "Preço médio caindo — revisar descontos",
    },
    {
      indicador: "Ciclo médio (dias)",
      atual: mesAtual.ciclo.toFixed(0),
      anterior: mesAnterior.ciclo.toFixed(0),
      leitura: mesAtual.ciclo <= mesAnterior.ciclo ? "Processo mais rápido" : "Processo mais lento — verificar travas",
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Painel executivo"
        subtitle="Decisões que dependem da diretoria e leitura do desempenho do mês"
        actions={<Button onClick={() => navigate({ to: "/aprovacoes" as never })}>Ir para aprovações</Button>}
      />

      <KpiGrid>
        <Kpi
          rotulo="Alçada da diretoria"
          valor={pendentes.length}
          tom={pendentes.length > 0 ? "atencao" : "positivo"}
          detalhe="Descontos acima da alçada do gerente"
          carregando={aprovacoes.isLoading}
        />
        <Kpi
          rotulo="Entregas no mês"
          valor={mesAtual.entregas}
          detalhe={`Mês anterior: ${mesAnterior.entregas}`}
          carregando={entregues.isLoading}
        />
        <Kpi
          rotulo="Veículos em processo"
          valor={emProcesso.data ?? 0}
          carregando={emProcesso.isLoading}
        />
        <Kpi
          rotulo="Transferências vencidas"
          valor={vencidas}
          tom={vencidas > 0 ? "critico" : "positivo"}
          detalhe="Prazo legal de 30 dias"
          carregando={transferencias.isLoading}
        />
      </KpiGrid>

      <Secao titulo="Decisões aguardando a diretoria" descricao="Ordenadas pela mais antiga">
        {aprovacoes.isLoading ? (
          <CarregandoBloco />
        ) : pendentes.length === 0 ? (
          <EstadoVazio mensagem="Nenhuma decisão pendente na alçada da diretoria." />
        ) : (
          <TabelaResponsiva
            cabecalho={["Cliente", "Valor proposto", "Desconto", "Margem", "Esperando há", ""]}
            cartoes={pendentes.map((a: any) => ({
              id: a.id,
              titulo: a.cliente_nome || "—",
              descricao: `${formatBRL(a.valor_proposto)}${
                a.desconto_percentual != null ? ` · desconto ${Number(a.desconto_percentual).toFixed(1)}%` : ""
              }${
                a.margem_percentual != null
                  ? ` · margem ${Number(a.margem_percentual).toFixed(1)}% (${formatBRL(a.margem_valor)})`
                  : ""
              }`,
              chips: (
                <span
                  className={cn(
                    "rounded-md px-2 py-1 text-xs font-semibold",
                    SEMAFORO_BADGE[diasDesde(a.solicitado_em) > 2 ? "vermelho" : "amarelo"],
                  )}
                >
                  Esperando há {diasDesde(a.solicitado_em)} dia(s)
                </span>
              ),
              acao: (
                <Button size="sm" onClick={() => navigate({ to: "/aprovacoes" as never })}>
                  Decidir
                </Button>
              ),
            }))}
          >
            {pendentes.map((a: any) => (
              <Linha key={a.id}>
                <td className="px-3 py-2 font-semibold">{a.cliente_nome || "—"}</td>
                <td className="px-3 py-2 tabular">{formatBRL(a.valor_proposto)}</td>
                <td className="px-3 py-2 tabular">
                  {a.desconto_percentual != null ? `${Number(a.desconto_percentual).toFixed(1)}%` : "—"}
                </td>
                <td className="px-3 py-2 tabular">
                  {a.margem_percentual != null
                    ? `${Number(a.margem_percentual).toFixed(1)}% · ${formatBRL(a.margem_valor)}`
                    : "—"}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={cn(
                      "rounded-md px-2 py-1 text-xs font-semibold",
                      SEMAFORO_BADGE[diasDesde(a.solicitado_em) > 2 ? "vermelho" : "amarelo"],
                    )}
                  >
                    {diasDesde(a.solicitado_em)} dia(s)
                  </span>
                </td>
                <td className="px-3 py-2 text-right">
                  <Button size="sm" onClick={() => navigate({ to: "/aprovacoes" as never })}>
                    Decidir
                  </Button>
                </td>
              </Linha>
            ))}
          </TabelaResponsiva>
        )}
      </Secao>

      <Secao titulo="Desempenho do mês" descricao="Comparação com o mês anterior e leitura do que o número indica">
        <TabelaResponsiva
          cabecalho={["Indicador", "Mês atual", "Mês anterior", "Leitura"]}
          cartoes={linhas.map((l) => ({
            id: l.indicador,
            titulo: `${l.indicador}: ${l.atual}`,
            descricao: `Mês anterior: ${l.anterior}`,
            chips: <span className="text-xs text-muted-foreground">{l.leitura}</span>,
          }))}
        >
          {linhas.map((l) => (
            <Linha key={l.indicador}>
              <td className="px-3 py-2 font-semibold">{l.indicador}</td>
              <td className="px-3 py-2 tabular">{l.atual}</td>
              <td className="px-3 py-2 tabular text-muted-foreground">{l.anterior}</td>
              <td className="px-3 py-2 text-muted-foreground">{l.leitura}</td>
            </Linha>
          ))}
        </TabelaResponsiva>
      </Secao>

      <Secao titulo="Onde olhar em seguida" descricao="Atalhos para o detalhe operacional">
        <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap [&>*]:w-full sm:[&>*]:w-auto">
          <Button variant="outline" onClick={() => navigate({ to: "/transferencias" as never })}>
            Transferências
          </Button>
          <Button variant="outline" onClick={() => navigate({ to: "/dashboard" as never })}>
            Indicadores detalhados
          </Button>
          <Button variant="outline" onClick={() => navigate({ to: "/auditoria" as never })}>
            Auditoria
          </Button>
        </div>
      </Secao>
    </div>
  );
}
