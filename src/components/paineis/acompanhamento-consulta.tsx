import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Kpi,
  KpiGrid,
  Secao,
  EstadoVazio,
  CarregandoBloco,
  Linha,
  TabelaResponsiva,
  BarraFiltros,
} from "@/components/painel-ui";

import { VeiculoStatusBadge } from "@/components/veiculo-status-badge";
import { formatDate, diasDesde } from "@/lib/format";
import { statusVeiculoLabel } from "@/lib/veiculo-status";

/** Tela de consulta: leitura do andamento, sem nenhuma ação de escrita. */
export function PainelAcompanhamento() {
  const [buscaInput, setBuscaInput] = useState("");
  const [busca, setBusca] = useState("");
  const [statusFiltro, setStatusFiltro] = useState("all");
  const [filialFiltro, setFilialFiltro] = useState("all");

  useEffect(() => {
    const t = setTimeout(() => setBusca(buscaInput.trim().toLowerCase()), 300);
    return () => clearTimeout(t);
  }, [buscaInput]);

  const q = useQuery({
    queryKey: ["consulta", "veiculos"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("veiculos")
        .select("id,prefixo_frota,prefixo,placa,modelo,filial,status_veiculo,updated_at,prazo_desejado")
        .order("updated_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const rows = (q.data ?? []) as any[];

  const filiais = useMemo(
    () => Array.from(new Set(rows.map((v) => v.filial).filter(Boolean))).sort(),
    [rows],
  );
  const statuses = useMemo(
    () => Array.from(new Set(rows.map((v) => v.status_veiculo))).sort(),
    [rows],
  );

  const filtrados = rows.filter((v) => {
    if (statusFiltro !== "all" && v.status_veiculo !== statusFiltro) return false;
    if (filialFiltro !== "all" && v.filial !== filialFiltro) return false;
    if (busca) {
      const hay = `${v.prefixo_frota ?? ""} ${v.prefixo ?? ""} ${v.placa ?? ""} ${v.modelo ?? ""}`.toLowerCase();
      if (!hay.includes(busca)) return false;
    }
    return true;
  });

  const disponiveis = rows.filter((v) => v.status_veiculo === "DISPONIVEL").length;
  const entregues = rows.filter((v) => v.status_veiculo === "ENTREGUE").length;
  const emProcesso = rows.length - disponiveis - entregues;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Acompanhamento"
        subtitle="Consulta somente leitura do andamento dos veículos em venda"
      />

      <KpiGrid>
        <Kpi rotulo="Veículos na base" valor={rows.length} carregando={q.isLoading} />
        <Kpi rotulo="Disponíveis" valor={disponiveis} carregando={q.isLoading} />
        <Kpi rotulo="Em processo" valor={emProcesso} carregando={q.isLoading} />
        <Kpi rotulo="Entregues" valor={entregues} tom="positivo" carregando={q.isLoading} />
      </KpiGrid>

      <BarraFiltros>
        <Input
          value={buscaInput}
          onChange={(e) => setBuscaInput(e.target.value)}
          placeholder="Buscar por prefixo, placa ou modelo"
          className="md:max-w-xs"
          aria-label="Buscar veículo"
        />
        <Select value={statusFiltro} onValueChange={setStatusFiltro}>
          <SelectTrigger className="md:w-56" aria-label="Filtrar por etapa">
            <SelectValue placeholder="Etapa" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as etapas</SelectItem>
            {statuses.map((s) => (
              <SelectItem key={s} value={s}>
                {statusVeiculoLabel(s)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filialFiltro} onValueChange={setFilialFiltro}>
          <SelectTrigger className="md:w-48" aria-label="Filtrar por filial">
            <SelectValue placeholder="Filial" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todas as filiais</SelectItem>
            {filiais.map((f) => (
              <SelectItem key={f} value={f}>
                {f}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </BarraFiltros>

      <Secao titulo="Veículos" descricao={`${filtrados.length} resultado(s)`}>
        {q.isLoading ? (
          <CarregandoBloco />
        ) : filtrados.length === 0 ? (
          <EstadoVazio mensagem="Nenhum veículo encontrado com esses filtros." />
        ) : (
          <TabelaResponsiva
            cabecalho={["Prefixo", "Placa", "Modelo", "Filial", "Etapa", "Sem movimento há", ""]}
            cartoes={filtrados.slice(0, 300).map((v) => ({
              id: v.id,
              titulo: `${v.prefixo_frota || v.prefixo || "—"} · ${v.placa || "s/placa"}`,
              descricao: `${v.modelo || "Sem modelo"}${v.filial ? ` · ${v.filial}` : ""}`,
              chips: (
                <>
                  <VeiculoStatusBadge status={v.status_veiculo} />
                  <span className="text-xs text-muted-foreground">
                    Sem movimento há {diasDesde(v.updated_at)} dia(s) · {formatDate(v.updated_at)}
                  </span>
                </>
              ),
              acao: (
                <Button asChild size="sm" variant="outline">
                  <Link to={"/veiculos/$id/linha-do-tempo" as never} params={{ id: v.id } as never}>
                    Linha do tempo
                  </Link>
                </Button>
              ),
            }))}
          >
            {filtrados.slice(0, 300).map((v) => (
              <Linha key={v.id}>
                <td className="px-3 py-2 font-bold tabular">{v.prefixo_frota || v.prefixo || "—"}</td>
                <td className="px-3 py-2 tabular">{v.placa || "—"}</td>
                <td className="px-3 py-2">{v.modelo || "—"}</td>
                <td className="px-3 py-2">{v.filial || "—"}</td>
                <td className="px-3 py-2">
                  <VeiculoStatusBadge status={v.status_veiculo} />
                </td>
                <td className="px-3 py-2 tabular">
                  {diasDesde(v.updated_at)} dia(s) · {formatDate(v.updated_at)}
                </td>
                <td className="px-3 py-2 text-right">
                  <Button asChild size="sm" variant="outline">
                    <Link to={"/veiculos/$id/linha-do-tempo" as never} params={{ id: v.id } as never}>
                      Linha do tempo
                    </Link>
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
