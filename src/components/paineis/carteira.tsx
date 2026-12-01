import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Kpi,
  KpiGrid,
  Secao,
  EstadoVazio,
  CarregandoBloco,
  Linha,
  TabelaResponsiva,
} from "@/components/painel-ui";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { SolicitarOrcamentoModal } from "@/components/solicitar-orcamento-modal";
import { DocumentosLoteModal } from "@/components/documentos-lote-modal";
import { useProfile } from "@/hooks/use-profile";
import { formatBRL, formatDate, diasDesde } from "@/lib/format";
import { SEMAFORO_BADGE, semaforoSla, textoSla, type Semaforo } from "@/lib/sla";
import { rotuloTipoChamado } from "@/lib/etapas";
import { ehGestao } from "@/lib/clientes";
import { statusVeiculoLabel, VEICULO_STATUS_ORDER } from "@/lib/veiculo-status";
import { diasRestantes, textoDiasRestantes } from "@/lib/transferencia";
import { cn } from "@/lib/utils";
import { PercursoVeiculoSecao } from "@/components/percurso-veiculo-secao";
import { Wrench, Paperclip } from "lucide-react";

interface AcaoPendente {
  id: string;
  oQueFazer: string;
  referencia: string;
  etapa: string;
  prazoTexto: string;
  semaforo: Semaforo;
  destino: { to: string; params?: Record<string, string> };
}

const CHAMADOS_COMERCIAIS = ["CONTRATO", "NOTA_FISCAL", "ENTREGA", "ENTREGA_POSVENDA"];
const ABERTOS = ["ABERTO", "EM_ANDAMENTO", "PENDENTE_TERCEIRO"] as const;

/** Áreas que o Comercial aciona logo após confirmar o valor de venda. */
const AREAS_INICIAIS: string[] = ["DOCUMENTACAO", "MULTAS_DEBITOS", "FINANCEIRO", "CONTRATO"];
const AREA_ROTULO: Record<string, string> = {
  DOCUMENTACAO: "Documentação",
  MULTAS_DEBITOS: "Multas e débitos",
  FINANCEIRO: "Financeiro",
  CONTRATO: "Contrato",
  PREPARACAO: "Preparação",
};

/** Trilhas contadas no acompanhamento das áreas acionadas. */
const TRILHAS_UNIDADE: string[] = ["DOCUMENTACAO", "MULTAS_DEBITOS", "FINANCEIRO", "PREPARACAO"];

/** Etapa atual da oportunidade = veículo menos avançado do lote. */
function etapaAtual(o: any): string {
  const veics = (o.oportunidade_veiculos ?? [])
    .map((ov: any) => ov.veiculo?.status_veiculo)
    .filter(Boolean) as string[];
  if (veics.length === 0) return "—";
  const menos = veics.reduce((a, b) =>
    VEICULO_STATUS_ORDER.indexOf(a as never) <= VEICULO_STATUS_ORDER.indexOf(b as never) ? a : b,
  );
  return statusVeiculoLabel(menos);
}

function tituloVeiculo(v: any): string {
  if (!v) return "Sem veículo";
  return `${v.prefixo_frota || v.prefixo || "—"} · ${v.placa || "s/placa"}`;
}

/** Períodos do bloco "Meu desempenho". */
type PeriodoDesempenho = "mes" | "3meses" | "ano";

/** Início do período selecionado, em ISO. */
function inicioPeriodo(p: PeriodoDesempenho): string {
  const hoje = new Date();
  if (p === "ano") return new Date(hoje.getFullYear(), 0, 1).toISOString();
  if (p === "3meses") return new Date(hoje.getFullYear(), hoje.getMonth() - 2, 1).toISOString();
  return new Date(hoje.getFullYear(), hoje.getMonth(), 1).toISOString();
}

/** Tela de trabalho do vendedor: o que ele precisa fazer agora. */
export function PainelCarteira() {
  const { data: profile } = useProfile();
  const navigate = useNavigate();
  const [sel, setSel] = useState<Record<string, boolean>>({});
  const [modalOpen, setModalOpen] = useState(false);
  const [loteOpen, setLoteOpen] = useState(false);
  const [periodo, setPeriodo] = useState<PeriodoDesempenho>("mes");

  /**
   * Resultado do próprio vendedor no período. A data de conclusão da venda é a
   * conclusão do chamado de ENTREGA, único carimbo de data existente no schema.
   */
  const desempenho = useQuery({
    enabled: !!profile?.id,
    queryKey: ["carteira", "desempenho", profile?.id, periodo],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chamados")
        .select(
          "id,oportunidade_id,concluido_em,veiculo:veiculos!chamados_veiculo_id_fkey(id,status_veiculo),oportunidade:oportunidades!chamados_oportunidade_id_fkey(id,status_oportunidade,responsavel_comercial_id,valor_total_proposto,valor_proposto)",
        )
        .eq("tipo", "ENTREGA")
        .eq("status", "CONCLUIDO")
        .gte("concluido_em", inicioPeriodo(periodo))
        .limit(500);
      if (error) throw error;
      const linhas = (data ?? []).filter(
        (c: any) =>
          c.oportunidade?.responsavel_comercial_id === profile!.id &&
          c.oportunidade?.status_oportunidade === "CONCLUIDA",
      );
      const oportunidades = new Map<string, any>();
      let veiculos = 0;
      for (const c of linhas as any[]) {
        if (c.veiculo?.status_veiculo === "ENTREGUE") veiculos += 1;
        if (c.oportunidade?.id) oportunidades.set(c.oportunidade.id, c.oportunidade);
      }
      const valor = [...oportunidades.values()].reduce(
        (s, o: any) => s + Number(o.valor_total_proposto ?? o.valor_proposto ?? 0),
        0,
      );
      return { vendas: oportunidades.size, valor, veiculos };
    },
  });


  const oportunidades = useQuery({
    enabled: !!profile,
    queryKey: ["carteira", "oportunidades", profile?.id, profile?.perfil],
    refetchInterval: 60_000,
    queryFn: async () => {
      let q = supabase
        .from("oportunidades")
        .select(
          "id,codigo,cliente_nome,status_oportunidade,valor_total_proposto,valor_proposto,desconto_percentual,prazo_entrega_prometido,criado_em,responsavel_comercial_id,oportunidade_veiculos(veiculo_id,valor_individual,veiculo:veiculos!oportunidade_veiculos_veiculo_id_fkey(id,prefixo_frota,prefixo,placa,status_veiculo))",
        )
        .order("criado_em", { ascending: false })
        .limit(200);
      // Vendedor vê apenas a própria carteira; gestão vê todas.
      if (!ehGestao(profile?.perfil) && profile?.id) {
        q = q.eq("responsavel_comercial_id", profile.id);
      }
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });


  const analise = useQuery({
    queryKey: ["carteira", "analise-preco"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("veiculos_seg")
        .select("id,prefixo_frota,prefixo,placa,modelo,preco_ata,custo_preparacao_orcado,updated_at")
        .eq("status_veiculo", "ORCAMENTO_CONCLUIDO")
        .order("updated_at", { ascending: true })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const chamadosComerciais = useQuery({
    queryKey: ["carteira", "chamados-comerciais"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chamados")
        .select(
          "id,codigo,tipo,status,aberto_em,prazo_sla,veiculo:veiculos!chamados_veiculo_id_fkey(id,prefixo_frota,prefixo,placa,modelo)",
        )
        .in("tipo", CHAMADOS_COMERCIAIS as any)
        .in("status", ABERTOS)
        .order("prazo_sla", { ascending: true })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const transferencias = useQuery({
    queryKey: ["carteira", "transferencias"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chamado_transferencia_info")
        .select(
          "chamado_id,prazo_limite,situacao,data_entrega,veiculo:veiculos!chamado_transferencia_info_veiculo_id_fkey(id,prefixo_frota,prefixo,placa)",
        )
        .neq("situacao", "TRANSFERIDO")
        .order("prazo_limite", { ascending: true })
        .limit(100);
      if (error) return [];
      return data ?? [];
    },
  });

  const emNegociacao = useQuery({
    queryKey: ["carteira", "acionar-areas"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data: veics, error } = await supabase
        .from("veiculos")
        .select("id,prefixo_frota,prefixo,placa,modelo,updated_at")
        .eq("status_veiculo", "EM_NEGOCIACAO")
        .order("updated_at", { ascending: true })
        .limit(100);
      if (error) throw error;
      const lista = veics ?? [];
      if (lista.length === 0) return [];
      const { data: chs } = await supabase
        .from("chamados")
        .select("veiculo_id,tipo,status")
        .in("veiculo_id", lista.map((v: any) => v.id))
        .in("tipo", AREAS_INICIAIS as any)
        .neq("status", "CANCELADO");
      const abertos = new Map<string, Set<string>>();
      (chs ?? []).forEach((c: any) => {
        if (!c.veiculo_id) return;
        const s = abertos.get(c.veiculo_id) ?? new Set<string>();
        s.add(c.tipo);
        abertos.set(c.veiculo_id, s);
      });
      return lista
        .map((v: any) => ({
          veiculo: v,
          faltando: AREAS_INICIAIS.filter((t) => !(abertos.get(v.id)?.has(t) ?? false)),
        }))
        .filter((r) => r.faltando.length > 0);
    },
  });

  /** Veículos já em execução: nenhum status pode ficar sem uma linha de ação. */
  const execucao = useQuery({
    queryKey: ["carteira", "execucao"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data: veics, error } = await supabase
        .from("veiculos")
        .select("id,prefixo_frota,prefixo,placa,modelo,updated_at,prazo_desejado,status_veiculo")
        .in("status_veiculo", [
          "AGUARDANDO_PAGAMENTO",
          "EM_PREPARACAO",
          "EM_REGULARIZACAO",
          "EM_CONTRATACAO",
          "PRONTO_PARA_ENTREGA",
          "ENTREGA_AGENDADA",
        ] as any)
        .order("updated_at", { ascending: true })
        .limit(150);
      if (error) throw error;
      const lista = veics ?? [];
      if (lista.length === 0) return [];
      const { data: chs } = await supabase
        .from("chamados")
        .select("id,veiculo_id,tipo,status")
        .in("veiculo_id", lista.map((v: any) => v.id))
        .neq("status", "CANCELADO");
      const porVeiculo = new Map<string, any[]>();
      (chs ?? []).forEach((c: any) => {
        if (!c.veiculo_id) return;
        porVeiculo.set(c.veiculo_id, [...(porVeiculo.get(c.veiculo_id) ?? []), c]);
      });
      return lista.map((v: any) => {
        const cs = porVeiculo.get(v.id) ?? [];
        const achar = (t: string) => cs.find((c) => c.tipo === t);
        return {
          veiculo: v,
          status: v.status_veiculo as string,
          concluidas: TRILHAS_UNIDADE.filter((t) => achar(t)?.status === "CONCLUIDO").length,
          contrato: achar("CONTRATO") ?? null,
          notaFiscal: achar("NOTA_FISCAL") ?? null,
          entrega: achar("ENTREGA") ?? null,
        };
      });
    },
  });



  const disponiveis = useQuery({
    queryKey: ["carteira", "disponiveis"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("veiculos_seg")
        .select("id,prefixo_frota,prefixo,placa,modelo,marca,ano_modelo,filial,preco_ata,updated_at")
        .eq("status_veiculo", "DISPONIVEL")
        .order("updated_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
  });

  const acoes = useMemo<AcaoPendente[]>(() => {
    const lista: AcaoPendente[] = [];

    for (const v of (analise.data ?? []) as any[]) {
      lista.push({
        id: `preco-${v.id}`,
        oQueFazer: "Analisar preço e propor valor de venda",
        referencia: tituloVeiculo(v),
        etapa: "Negociação",
        prazoTexto: `Orçamento devolvido há ${diasDesde(v.updated_at)} dia(s)`,
        semaforo: diasDesde(v.updated_at) > 3 ? "vermelho" : "amarelo",
        destino: { to: "/analise-preco/$id", params: { id: v.id } },
      });
    }

    for (const r of (emNegociacao.data ?? []) as any[]) {
      const dias = diasDesde(r.veiculo.updated_at);
      lista.push({
        id: `acionar-${r.veiculo.id}`,
        oQueFazer: `Acionar ${r.faltando.map((t: string) => AREA_ROTULO[t]).join(", ")}`,
        referencia: tituloVeiculo(r.veiculo),
        etapa: "Acionamento de áreas",
        prazoTexto: `Em negociação há ${dias} dia(s)`,
        semaforo: dias > 3 ? "vermelho" : "amarelo",
        destino: { to: "/veiculos/$id", params: { id: r.veiculo.id } },
      });
    }

    for (const r of (execucao.data ?? []) as any[]) {
      const v = r.veiculo;
      const dias = diasDesde(v.updated_at);
      const base = {
        referencia: tituloVeiculo(v),
        destino: { to: "/veiculos/$id", params: { id: v.id } },
      };
      if (
        r.status === "EM_REGULARIZACAO" ||
        r.status === "AGUARDANDO_PAGAMENTO" ||
        r.status === "EM_PREPARACAO"
      ) {
        lista.push({
          ...base,
          id: `exec-reg-${v.id}`,
          oQueFazer: `Acompanhar áreas acionadas (${r.concluidas} de ${TRILHAS_UNIDADE.length} concluídas)`,
          etapa: "Execução das áreas",
          prazoTexto: `Nesta etapa há ${dias} dia(s)`,
          semaforo: dias > 7 ? "vermelho" : "amarelo",
        });
      } else if (r.status === "EM_CONTRATACAO" && !r.contrato) {
        lista.push({
          ...base,
          id: `exec-contrato-${v.id}`,
          oQueFazer: "Preparar contrato",
          etapa: "Contrato",
          prazoTexto: `Aguardando acionamento há ${dias} dia(s)`,
          semaforo: dias > 2 ? "vermelho" : "amarelo",
        });
      } else if (r.status === "PRONTO_PARA_ENTREGA" && r.notaFiscal?.status !== "CONCLUIDO") {
        lista.push({
          ...base,
          id: `exec-nf-${v.id}`,
          oQueFazer: "Emitir nota fiscal — liberado e parado",
          etapa: "Nota fiscal",
          prazoTexto: `Liberado há ${dias} dia(s)`,
          semaforo: "vermelho" as Semaforo,
          destino: r.notaFiscal
            ? { to: "/chamados/$id", params: { id: r.notaFiscal.id } }
            : base.destino,
        });
      } else if (r.status === "ENTREGA_AGENDADA" && !r.entrega) {
        lista.push({
          ...base,
          id: `exec-entrega-${v.id}`,
          oQueFazer: "Realizar entrega",
          etapa: "Entrega",
          prazoTexto: v.prazo_desejado
            ? `Entrega agendada para ${formatDate(v.prazo_desejado)}`
            : `Aguardando entrega há ${dias} dia(s)`,
          semaforo: "amarelo" as Semaforo,
        });
      }
    }




    for (const c of (chamadosComerciais.data ?? []) as any[]) {
      const sem = semaforoSla(c.prazo_sla, c.status);
      lista.push({
        id: `chamado-${c.id}`,
        oQueFazer:
          c.tipo === "CONTRATO"
            ? "Concluir contrato e anexar assinaturas"
            : c.tipo === "NOTA_FISCAL"
              ? "Emitir a nota fiscal"
              : "Confirmar a entrega do veículo",
        referencia: tituloVeiculo(c.veiculo),
        etapa: rotuloTipoChamado(c.tipo),
        prazoTexto: textoSla(c.prazo_sla, c.status),
        semaforo: sem,
        destino: { to: "/chamados/$id", params: { id: c.id } },
      });
    }

    for (const t of (transferencias.data ?? []) as any[]) {
      const dias = diasRestantes(t.prazo_limite);
      if (dias !== null && dias > 15) continue;
      lista.push({
        id: `transf-${t.chamado_id}`,
        oQueFazer: "Cobrar a transferência de propriedade do comprador",
        referencia: tituloVeiculo(t.veiculo),
        etapa: "Transferência",
        prazoTexto: textoDiasRestantes(dias),
        semaforo: dias !== null && dias < 0 ? "vermelho" : "amarelo",
        destino: { to: "/chamados/$id", params: { id: t.chamado_id } },
      });
    }

    const ordem: Record<Semaforo, number> = { vermelho: 0, amarelo: 1, sem: 2, verde: 3, encerrado: 4 };
    return lista.sort((a, b) => ordem[a.semaforo] - ordem[b.semaforo]);
  }, [analise.data, emNegociacao.data, execucao.data, chamadosComerciais.data, transferencias.data]);

  const carregando =
    analise.isLoading ||
    emNegociacao.isLoading ||
    execucao.isLoading ||
    chamadosComerciais.isLoading ||
    transferencias.isLoading;

  const vencidas = acoes.filter((a) => a.semaforo === "vermelho").length;
  const emAndamento = (oportunidades.data ?? []).filter(
    (o: any) => !["GANHA", "PERDIDA", "CANCELADA", "CONCLUIDA"].includes(o.status_oportunidade),
  );
  const valorCarteira = emAndamento.reduce(
    (s: number, o: any) => s + Number(o.valor_total_proposto ?? o.valor_proposto ?? 0),
    0,
  );

  // Veículos de todas as oportunidades abertas da carteira, para o anexo em lote.
  const veiculosDaCarteira = useMemo(() => {
    const mapa = new Map<string, any>();
    for (const o of emAndamento as any[]) {
      for (const ov of o.oportunidade_veiculos ?? []) {
        const v = ov.veiculo;
        if (v?.id && !mapa.has(v.id)) mapa.set(v.id, v);
      }
    }
    return [...mapa.values()];
  }, [emAndamento]);

  const selecionados = useMemo(
    () => (disponiveis.data ?? []).filter((v: any) => sel[v.id]),
    [disponiveis.data, sel],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Minha carteira"
        subtitle="O que precisa da sua ação agora, suas oportunidades e os veículos disponíveis para prospecção"
        actions={
          <Button onClick={() => setModalOpen(true)} disabled={selecionados.length === 0} className="gap-2">
            <Wrench className="h-4 w-4" />
            Solicitar orçamento{selecionados.length > 0 ? ` (${selecionados.length})` : ""}
          </Button>
        }
      />

      <KpiGrid>
        <Kpi
          rotulo="Aguardando minha ação"
          valor={acoes.length}
          tom={acoes.length > 0 ? "atencao" : "positivo"}
          carregando={carregando}
        />
        <Kpi rotulo="Fora do prazo" valor={vencidas} tom={vencidas > 0 ? "critico" : "positivo"} carregando={carregando} />
        <Kpi
          rotulo="Oportunidades abertas"
          valor={emAndamento.length}
          carregando={oportunidades.isLoading}
        />
        <Kpi
          rotulo="Valor em negociação"
          valor={<span className="text-2xl">{formatBRL(valorCarteira)}</span>}
          carregando={oportunidades.isLoading}
        />
      </KpiGrid>

      <Secao
        titulo="Meu desempenho"
        descricao="Resultados das suas vendas no período"
        acoes={
          <Select value={periodo} onValueChange={(v) => setPeriodo(v as PeriodoDesempenho)}>
            <SelectTrigger className="w-full sm:w-[190px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="mes">Mês atual</SelectItem>
              <SelectItem value="3meses">Últimos 3 meses</SelectItem>
              <SelectItem value="ano">Ano atual</SelectItem>
            </SelectContent>
          </Select>
        }
      >
        <div className="space-y-2">
          <KpiGrid>
            <Kpi
              rotulo="Vendas concluídas"
              valor={desempenho.data?.vendas ?? 0}
              carregando={desempenho.isLoading}
            />
            <Kpi
              rotulo="Valor entregue"
              valor={<span className="text-2xl">{formatBRL(desempenho.data?.valor ?? 0)}</span>}
              tom="positivo"
              carregando={desempenho.isLoading}
            />
            <Kpi
              rotulo="Veículos entregues"
              valor={desempenho.data?.veiculos ?? 0}
              carregando={desempenho.isLoading}
            />
            <Kpi
              rotulo="Ticket médio"
              valor={
                desempenho.data && desempenho.data.vendas > 0 ? (
                  <span className="text-2xl">
                    {formatBRL(desempenho.data.valor / desempenho.data.vendas)}
                  </span>
                ) : (
                  "—"
                )
              }
              carregando={desempenho.isLoading}
            />
          </KpiGrid>
          {!desempenho.isLoading && (desempenho.data?.vendas ?? 0) === 0 && (
            <p className="text-sm text-muted-foreground">Nenhuma venda concluída neste período.</p>
          )}
        </div>
      </Secao>

      <Secao
        titulo="Aguardando minha ação"
        descricao="Fila única: preço a propor, contrato, nota fiscal, entrega e transferência"
      >
        {carregando ? (
          <CarregandoBloco />
        ) : acoes.length === 0 ? (
          <EstadoVazio mensagem="Nada aguardando você agora. Prospecte um veículo disponível abaixo." />
        ) : (
          <TabelaResponsiva
            cabecalho={["O que fazer", "Referência", "Etapa", "Prazo", ""]}
            cartoes={acoes.map((a) => ({
              id: a.id,
              titulo: a.referencia,
              descricao: `${a.oQueFazer} · ${a.etapa}`,
              chips: (
                <span className={cn("rounded-md px-2 py-1 text-xs font-semibold", SEMAFORO_BADGE[a.semaforo])}>
                  {a.prazoTexto}
                </span>
              ),
              acao: (
                <Button
                  size="sm"
                  onClick={() => navigate({ to: a.destino.to as never, params: a.destino.params as never })}
                >
                  Abrir
                </Button>
              ),
            }))}
          >
            {acoes.map((a) => (
              <Linha key={a.id}>
                <td className="px-3 py-2 font-semibold">{a.oQueFazer}</td>
                <td className="px-3 py-2 tabular">{a.referencia}</td>
                <td className="px-3 py-2">{a.etapa}</td>
                <td className="px-3 py-2">
                  <span className={cn("rounded-md px-2 py-1 text-xs font-semibold", SEMAFORO_BADGE[a.semaforo])}>
                    {a.prazoTexto}
                  </span>
                </td>
                <td className="px-3 py-2 text-right">
                  <Button
                    size="sm"
                    onClick={() => navigate({ to: a.destino.to as never, params: a.destino.params as never })}
                  >
                    Abrir
                  </Button>
                </td>
              </Linha>
            ))}
          </TabelaResponsiva>
        )}
      </Secao>

      <PercursoVeiculoSecao />

      <Secao
        titulo="Minhas oportunidades"
        descricao="Negociações em andamento, com veículos e valores do lote"
        acoes={
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            disabled={veiculosDaCarteira.length === 0}
            onClick={() => setLoteOpen(true)}
          >
            <Paperclip className="h-4 w-4" />
            Anexar documentos em lote
          </Button>
        }
      >
        {oportunidades.isLoading ? (
          <CarregandoBloco />
        ) : emAndamento.length === 0 ? (
          <EstadoVazio mensagem="Nenhuma oportunidade aberta na sua carteira." />
        ) : (
          <TabelaResponsiva
            cabecalho={["Código", "Cliente", "Veículos", "Valor", "Desconto", "Etapa atual", "Situação", "Aberta há"]}
            cartoes={emAndamento.map((o: any) => ({
              id: o.id,
              titulo: `${o.codigo} · ${o.cliente_nome ?? "Sem cliente"}`,
              descricao: `${o.oportunidade_veiculos?.length ?? 0} veículo(s) · ${formatBRL(
                o.valor_total_proposto ?? o.valor_proposto,
              )}${
                o.desconto_percentual != null
                  ? ` · desconto ${Number(o.desconto_percentual).toFixed(1)}%`
                  : ""
              }`,
              chips: (
                <>
                  <span className="rounded-md bg-secondary px-2 py-1 text-xs font-semibold text-secondary-foreground">
                    {String(o.status_oportunidade).replaceAll("_", " ")}
                  </span>
                  <span className="rounded-md bg-muted px-2 py-1 text-xs font-semibold">
                    {etapaAtual(o)}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Aberta há {diasDesde(o.criado_em)} dia(s)
                  </span>
                </>
              ),
            }))}
          >
            {emAndamento.map((o: any) => (
              <Linha key={o.id}>
                <td className="px-3 py-2 font-bold tabular">{o.codigo}</td>
                <td className="px-3 py-2">{o.cliente_nome}</td>
                <td className="px-3 py-2 tabular">{o.oportunidade_veiculos?.length ?? 0}</td>
                <td className="px-3 py-2 tabular">
                  {formatBRL(o.valor_total_proposto ?? o.valor_proposto)}
                </td>
                <td className="px-3 py-2 tabular">
                  {o.desconto_percentual != null ? `${Number(o.desconto_percentual).toFixed(1)}%` : "—"}
                </td>
                <td className="px-3 py-2">{etapaAtual(o)}</td>
                <td className="px-3 py-2">{String(o.status_oportunidade).replaceAll("_", " ")}</td>
                <td className="px-3 py-2 tabular">{diasDesde(o.criado_em)} dia(s)</td>
              </Linha>
            ))}
          </TabelaResponsiva>
        )}
      </Secao>

      <Secao
        titulo="Veículos disponíveis"
        descricao="Selecione um ou mais veículos e envie para orçamento da Manutenção"
      >
        {disponiveis.isLoading ? (
          <CarregandoBloco />
        ) : (disponiveis.data ?? []).length === 0 ? (
          <EstadoVazio mensagem="Nenhum veículo disponível no momento." />
        ) : (
          <TabelaResponsiva
            cabecalho={["", "Prefixo", "Placa", "Modelo", "Ano", "Filial", "Preço ata", ""]}
            cartoes={(disponiveis.data ?? []).map((v: any) => ({
              id: v.id,
              titulo: `${v.prefixo_frota || v.prefixo || "—"} · ${v.placa || "s/placa"}`,
              descricao: `${v.modelo || "Sem modelo"} · ${v.ano_modelo || "ano n/d"}${
                v.filial ? ` · ${v.filial}` : ""
              } · ${formatBRL(v.preco_ata)}`,
              chips: (
                <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-foreground">
                  <Checkbox
                    checked={!!sel[v.id]}
                    onCheckedChange={(c) => setSel((p) => ({ ...p, [v.id]: !!c }))}
                    aria-label={`Selecionar ${v.prefixo_frota || v.placa}`}
                  />
                  Selecionar para orçamento
                </label>
              ),
              acao: (
                <Button asChild size="sm" variant="outline">
                  <Link to={"/veiculos/$id" as never} params={{ id: v.id } as never}>
                    Abrir
                  </Link>
                </Button>
              ),
            }))}
          >
            {(disponiveis.data ?? []).map((v: any) => (
              <Linha key={v.id}>
                <td className="px-3 py-2">
                  <Checkbox
                    checked={!!sel[v.id]}
                    onCheckedChange={(c) => setSel((p) => ({ ...p, [v.id]: !!c }))}
                    aria-label={`Selecionar ${v.prefixo_frota || v.placa}`}
                  />
                </td>
                <td className="px-3 py-2 font-bold tabular">{v.prefixo_frota || v.prefixo || "—"}</td>
                <td className="px-3 py-2 tabular">{v.placa || "—"}</td>
                <td className="px-3 py-2">{v.modelo || "—"}</td>
                <td className="px-3 py-2 tabular">{v.ano_modelo || "—"}</td>
                <td className="px-3 py-2">{v.filial || "—"}</td>
                <td className="px-3 py-2 tabular">{formatBRL(v.preco_ata)}</td>
                <td className="px-3 py-2 text-right">
                  <Button asChild size="sm" variant="outline">
                    <Link to={"/veiculos/$id" as never} params={{ id: v.id } as never}>
                      Abrir
                    </Link>
                  </Button>
                </td>
              </Linha>
            ))}
          </TabelaResponsiva>
        )}
      </Secao>


      <Card className="p-4 text-sm text-muted-foreground">
        Prazo prometido mais próximo:{" "}
        <strong className="text-foreground">
          {formatDate(
            emAndamento
              .map((o: any) => o.prazo_entrega_prometido)
              .filter(Boolean)
              .sort()[0] ?? null,
          )}
        </strong>
      </Card>

      <DocumentosLoteModal open={loteOpen} onOpenChange={setLoteOpen} veiculos={veiculosDaCarteira} />

      <SolicitarOrcamentoModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        veiculos={selecionados as any}
        onDone={() => {
          setSel({});
          disponiveis.refetch();
          analise.refetch();
        }}
      />
    </div>
  );
}
