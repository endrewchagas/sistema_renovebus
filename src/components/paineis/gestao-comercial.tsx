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
import { diasRestantes, textoDiasRestantes } from "@/lib/transferencia";
import { cn } from "@/lib/utils";
import { PercursoVeiculoSecao } from "@/components/percurso-veiculo-secao";

const ABERTOS = ["ABERTO", "EM_ANDAMENTO", "PENDENTE_TERCEIRO"] as const;

function nomeVeiculo(v: any): string {
  if (!v) return "—";
  return `${v.prefixo_frota || v.prefixo || "—"} · ${v.placa || "s/placa"}`;
}

/** Tela de trabalho do gerente comercial: decidir alçadas e destravar o processo. */
export function PainelGestaoComercial() {
  const navigate = useNavigate();

  const aprovacoes = useQuery({
    queryKey: ["gestao", "aprovacoes"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("aprovacoes")
        .select(
          "id,nivel,decisao,solicitado_em,cliente_nome,valor_proposto,desconto_percentual,margem_percentual,preco_ata,solicitante_id",
        )
        .eq("decisao", "PENDENTE")
        .order("solicitado_em", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const time = useQuery({
    queryKey: ["gestao", "time"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("oportunidades")
        .select(
          "id,codigo,status_oportunidade,valor_total_proposto,valor_proposto,desconto_percentual,criado_em,responsavel_comercial_id",
        )
        .limit(500);
      if (error) throw error;
      const ids = Array.from(
        new Set((data ?? []).map((o: any) => o.responsavel_comercial_id).filter(Boolean)),
      );
      let nomes: Record<string, string> = {};
      if (ids.length) {
        const { data: profs } = await supabase.from("profiles").select("id,nome").in("id", ids as string[]);
        nomes = Object.fromEntries((profs ?? []).map((p: any) => [p.id, p.nome ?? "Sem nome"]));
      }
      return (data ?? []).map((o: any) => ({
        ...o,
        vendedor: o.responsavel_comercial_id ? (nomes[o.responsavel_comercial_id] ?? "Sem nome") : "Sem responsável",
      }));
    },
  });

  const contratos = useQuery({
    queryKey: ["gestao", "contratos"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chamados")
        .select("id,codigo,tipo,status,aberto_em,veiculo:veiculos!chamados_veiculo_id_fkey(prefixo_frota,prefixo,placa)")
        .in("tipo", ["CONTRATO", "FINANCEIRO"] as any)
        .in("status", ABERTOS)
        .order("aberto_em", { ascending: true })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const bloqueios = useQuery({
    queryKey: ["gestao", "bloqueios"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chamado_multas_info")
        .select("chamado_id,bloqueio_descricao,bloqueio_impeditivo")
        .eq("bloqueio_impeditivo", true);
      if (error) return [];
      return data ?? [];
    },
  });

  const transferencias = useQuery({
    queryKey: ["gestao", "transferencias"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chamado_transferencia_info")
        .select(
          "chamado_id,prazo_limite,situacao,veiculo:veiculos!chamado_transferencia_info_veiculo_id_fkey(prefixo_frota,prefixo,placa)",
        )
        .neq("situacao", "TRANSFERIDO")
        .order("prazo_limite", { ascending: true });
      if (error) return [];
      return data ?? [];
    },
  });

  const travas = useMemo(() => {
    const itens: { id: string; trava: string; referencia: string; ha: string; critico: boolean; chamado: string }[] = [];
    for (const c of (contratos.data ?? []) as any[]) {
      const dias = diasDesde(c.aberto_em);
      itens.push({
        id: c.id,
        trava: c.tipo === "CONTRATO" ? "Contrato sem assinatura" : "Aguardando quitação do Financeiro",
        referencia: nomeVeiculo(c.veiculo),
        ha: `${dias} dia(s)`,
        critico: dias > 5,
        chamado: c.id,
      });
    }
    for (const b of (bloqueios.data ?? []) as any[]) {
      itens.push({
        id: `bloq-${b.chamado_id}`,
        trava: `Bloqueio impeditivo: ${b.bloqueio_descricao || "sem descrição"}`,
        referencia: "Multas e débitos",
        ha: "—",
        critico: true,
        chamado: b.chamado_id,
      });
    }
    for (const t of (transferencias.data ?? []) as any[]) {
      const dias = diasRestantes(t.prazo_limite);
      if (dias === null || dias > 0) continue;
      itens.push({
        id: `tr-${t.chamado_id}`,
        trava: "Transferência fora do prazo legal",
        referencia: nomeVeiculo(t.veiculo),
        ha: textoDiasRestantes(dias),
        critico: true,
        chamado: t.chamado_id,
      });
    }
    return itens.sort((a, b) => Number(b.critico) - Number(a.critico));
  }, [contratos.data, bloqueios.data, transferencias.data]);

  const porVendedor = useMemo(() => {
    const mapa = new Map<string, { vendedor: string; abertas: number; valor: number; descontoSoma: number; comDesconto: number }>();
    for (const o of (time.data ?? []) as any[]) {
      if (["GANHA", "PERDIDA", "CANCELADA", "CONCLUIDA"].includes(o.status_oportunidade)) continue;
      const g = mapa.get(o.vendedor) ?? { vendedor: o.vendedor, abertas: 0, valor: 0, descontoSoma: 0, comDesconto: 0 };
      g.abertas += 1;
      g.valor += Number(o.valor_total_proposto ?? o.valor_proposto ?? 0);
      if (o.desconto_percentual != null) {
        g.descontoSoma += Number(o.desconto_percentual);
        g.comDesconto += 1;
      }
      mapa.set(o.vendedor, g);
    }
    return Array.from(mapa.values()).sort((a, b) => b.valor - a.valor);
  }, [time.data]);

  const pendentes = aprovacoes.data ?? [];
  const maisAntiga = pendentes[0] ? diasDesde(pendentes[0].solicitado_em) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gestão comercial"
        subtitle="Aprovações da sua alçada, desempenho do time e travas que estão segurando o processo"
        actions={
          <Button onClick={() => navigate({ to: "/aprovacoes" as never })}>Ir para aprovações</Button>
        }
      />

      <KpiGrid>
        <Kpi
          rotulo="Aprovações pendentes"
          valor={pendentes.length}
          tom={pendentes.length > 0 ? "atencao" : "positivo"}
          carregando={aprovacoes.isLoading}
        />
        <Kpi
          rotulo="Espera mais antiga"
          valor={`${maisAntiga}d`}
          tom={maisAntiga > 2 ? "critico" : "neutro"}
          carregando={aprovacoes.isLoading}
        />
        <Kpi
          rotulo="Travas do processo"
          valor={travas.length}
          tom={travas.some((t) => t.critico) ? "critico" : "neutro"}
          carregando={contratos.isLoading}
        />
        <Kpi
          rotulo="Valor em negociação"
          valor={<span className="text-2xl">{formatBRL(porVendedor.reduce((s, v) => s + v.valor, 0))}</span>}
          carregando={time.isLoading}
        />
      </KpiGrid>

      <Secao titulo="Aprovações aguardando decisão" descricao="Ordenadas pela mais antiga">
        {aprovacoes.isLoading ? (
          <CarregandoBloco />
        ) : pendentes.length === 0 ? (
          <EstadoVazio mensagem="Nenhuma aprovação pendente." />
        ) : (
          <TabelaResponsiva
            cabecalho={["Cliente", "Nível", "Valor proposto", "Desconto", "Margem", "Esperando há", ""]}
            cartoes={pendentes.map((a: any) => ({
              id: a.id,
              titulo: a.cliente_nome || "—",
              descricao: `${a.nivel === "GERENTE" ? "Gerente" : "Diretoria"} · ${formatBRL(a.valor_proposto)}${
                a.desconto_percentual != null ? ` · desconto ${Number(a.desconto_percentual).toFixed(1)}%` : ""
              }${a.margem_percentual != null ? ` · margem ${Number(a.margem_percentual).toFixed(1)}%` : ""}`,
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
                <td className="px-3 py-2">{a.nivel === "GERENTE" ? "Gerente" : "Diretoria"}</td>
                <td className="px-3 py-2 tabular">{formatBRL(a.valor_proposto)}</td>
                <td className="px-3 py-2 tabular">
                  {a.desconto_percentual != null ? `${Number(a.desconto_percentual).toFixed(1)}%` : "—"}
                </td>
                <td className="px-3 py-2 tabular">
                  {a.margem_percentual != null ? `${Number(a.margem_percentual).toFixed(1)}%` : "—"}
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

      <Secao titulo="Carteira do time" descricao="Oportunidades abertas por vendedor">
        {time.isLoading ? (
          <CarregandoBloco />
        ) : porVendedor.length === 0 ? (
          <EstadoVazio mensagem="Nenhuma oportunidade aberta no time." />
        ) : (
          <TabelaResponsiva
            cabecalho={["Vendedor", "Oportunidades", "Valor", "Desconto médio"]}
            cartoes={porVendedor.map((v) => ({
              id: v.vendedor,
              titulo: v.vendedor,
              descricao: `${v.abertas} oportunidade(s) · ${formatBRL(v.valor)}`,
              chips: (
                <span className="text-xs text-muted-foreground">
                  Desconto médio: {v.comDesconto ? `${(v.descontoSoma / v.comDesconto).toFixed(1)}%` : "—"}
                </span>
              ),
            }))}
          >
            {porVendedor.map((v) => (
              <Linha key={v.vendedor}>
                <td className="px-3 py-2 font-semibold">{v.vendedor}</td>
                <td className="px-3 py-2 tabular">{v.abertas}</td>
                <td className="px-3 py-2 tabular">{formatBRL(v.valor)}</td>
                <td className="px-3 py-2 tabular">
                  {v.comDesconto ? `${(v.descontoSoma / v.comDesconto).toFixed(1)}%` : "—"}
                </td>
              </Linha>
            ))}
          </TabelaResponsiva>
        )}
      </Secao>

      <PercursoVeiculoSecao />

      <Secao titulo="Travas do processo" descricao="Onde a venda parou e quem precisa agir">
        {contratos.isLoading ? (
          <CarregandoBloco />
        ) : travas.length === 0 ? (
          <EstadoVazio mensagem="Nenhuma trava aberta." />
        ) : (
          <TabelaResponsiva
            cabecalho={["Trava", "Referência", "Tempo", ""]}
            cartoes={travas.map((t) => ({
              id: t.id,
              titulo: t.referencia,
              descricao: t.trava,
              chips: (
                <span
                  className={cn(
                    "rounded-md px-2 py-1 text-xs font-semibold",
                    SEMAFORO_BADGE[t.critico ? "vermelho" : "amarelo"],
                  )}
                >
                  {t.ha}
                </span>
              ),
              acao: (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => navigate({ to: "/chamados/$id" as never, params: { id: t.chamado } as never })}
                >
                  Abrir chamado
                </Button>
              ),
            }))}
          >
            {travas.map((t) => (
              <Linha key={t.id}>
                <td className="px-3 py-2 font-semibold">{t.trava}</td>
                <td className="px-3 py-2 tabular">{t.referencia}</td>
                <td className="px-3 py-2">
                  <span
                    className={cn(
                      "rounded-md px-2 py-1 text-xs font-semibold",
                      SEMAFORO_BADGE[t.critico ? "vermelho" : "amarelo"],
                    )}
                  >
                    {t.ha}
                  </span>
                </td>
                <td className="px-3 py-2 text-right">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => navigate({ to: "/chamados/$id" as never, params: { id: t.chamado } as never })}
                  >
                    Abrir chamado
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
