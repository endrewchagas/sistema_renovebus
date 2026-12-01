import { createFileRoute, Link } from "@tanstack/react-router";
import { useId, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useProfile } from "@/hooks/use-profile";
import { formatBRL, formatDate } from "@/lib/format";
import { diasRestantes } from "@/lib/transferencia";
import { statusVeiculoLabel } from "@/lib/veiculo-status";
import { CHAMADO_STATUS_LABEL } from "@/lib/trilhas";
import type { Perfil } from "@/lib/perfis";

export const Route = createFileRoute("/_authenticated/dashboard")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Dashboard — Gestão de venda de veículos" },
      {
        name: "description",
        content:
          "Indicadores de veículos por status, SLA vencido, tempo de ciclo, custo de preparação e margem das vendas.",
      },
      { property: "og:title", content: "Dashboard de vendas de veículos" },
      {
        property: "og:description",
        content: "Visão gerencial por período, filial e responsável.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

const TIPO_LABEL: Record<string, string> = {
  ORCAMENTO: "Orçamento (Manutenção)",
  ORCAMENTO_REVISAO: "Revisão de orçamento (Manutenção)",
  RETIRADA_EMBARCADOS: "Retirada de embarcados (Manutenção)",
  PREPARACAO: "Preparação (Manutenção)",
  DOCUMENTACAO: "Documentação",
  MULTAS_DEBITOS: "Multas e débitos",
  FINANCEIRO: "Financeiro",
};

const NIVEL_LABEL: Record<string, string> = {
  GERENTE: "Gerente comercial",
  DIRETORIA: "Diretoria",
};

const PERFIS_GERENCIAIS: Perfil[] = ["administrador", "diretoria", "gerente_comercial"];

/** Tipos de chamado que cada perfil operacional enxerga. */
function tiposDoPerfil(perfil: Perfil): string[] | null {
  switch (perfil) {
    case "manutencao":
      return ["ORCAMENTO", "ORCAMENTO_REVISAO", "RETIRADA_EMBARCADOS", "PREPARACAO"];
    case "documentacao":
      return ["DOCUMENTACAO"];
    case "multas_debitos":
      return ["MULTAS_DEBITOS"];
    case "financeiro":
      return ["FINANCEIRO"];
    default:
      return null;
  }
}

function isoHoje(offsetDias = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDias);
  return d.toISOString().slice(0, 10);
}

function media(nums: number[]): number {
  if (nums.length === 0) return 0;
  return nums.reduce((s, n) => s + n, 0) / nums.length;
}

function desvioPadrao(nums: number[]): number {
  if (nums.length < 2) return 0;
  const m = media(nums);
  return Math.sqrt(media(nums.map((n) => (n - m) ** 2)));
}

interface Filtros {
  de: string;
  ate: string;
  filial: string;
  responsavel: string;
}

export function Dashboard() {
  const uid = useId();
  const { data: profile, isLoading: carregandoPerfil } = useProfile();
  const perfil = profile?.perfil;
  const gerencial = !!perfil && PERFIS_GERENCIAIS.includes(perfil);
  const tiposPerfil = perfil ? tiposDoPerfil(perfil) : null;

  const [filtros, setFiltros] = useState<Filtros>({
    de: isoHoje(-90),
    ate: isoHoje(),
    filial: "todas",
    responsavel: "todos",
  });

  const opcoesQ = useQuery({
    queryKey: ["dashboard", "opcoes"],
    queryFn: async () => {
      const [{ data: veic }, { data: pessoas }] = await Promise.all([
        supabase.from("veiculos").select("filial").not("filial", "is", null),
        supabase.from("profiles").select("id,nome,nome_completo").eq("ativo", true).order("nome"),
      ]);
      const filiais = Array.from(
        new Set((veic ?? []).map((v: { filial: string | null }) => v.filial).filter(Boolean) as string[]),
      ).sort();
      return { filiais, pessoas: pessoas ?? [] };
    },
    staleTime: 300_000,
  });

  const dadosQ = useQuery({
    queryKey: ["dashboard", "dados", filtros, perfil ?? ""],
    enabled: !!perfil,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const deIso = `${filtros.de}T00:00:00`;
      const ateIso = `${filtros.ate}T23:59:59`;

      let vq = supabase
        .from("veiculos_seg")
        .select(
          "id,status_veiculo,filial,responsavel_id,created_at,updated_at,preco_ata,custo_preparacao_orcado,custo_preparacao_realizado,valor_de_venda,desconto_pct",
        );
      if (filtros.filial !== "todas") vq = vq.eq("filial", filtros.filial);
      if (filtros.responsavel !== "todos") vq = vq.eq("responsavel_id", filtros.responsavel);
      const { data: veiculos, error: ev } = await vq;
      if (ev) throw ev;
      const lista = veiculos ?? [];
      const idsFiltrados = lista.map((v) => v.id);
      const filtraPorVeiculo = filtros.filial !== "todas" || filtros.responsavel !== "todos";

      let cq = supabase
        .from("chamados")
        .select("id,codigo,tipo,status,aberto_em,concluido_em,prazo_sla,veiculo_id,responsavel_id,solicitante_id")
        .gte("aberto_em", deIso)
        .lte("aberto_em", ateIso);
      if (tiposPerfil) cq = cq.in("tipo", tiposPerfil as never);
      if (filtraPorVeiculo) {
        if (idsFiltrados.length === 0) cq = cq.eq("veiculo_id", "00000000-0000-0000-0000-000000000000");
        else cq = cq.in("veiculo_id", idsFiltrados as string[]);
      }
      const { data: chamados, error: ec } = await cq;
      if (ec) throw ec;

      let aprovacoes: {
        nivel: string;
        decisao: string;
        margem_percentual: number | null;
        solicitado_em: string;
      }[] = [];
      if (gerencial) {
        let aq = supabase
          .from("aprovacoes")
          .select("nivel,decisao,margem_percentual,solicitado_em,veiculo_id")
          .gte("solicitado_em", deIso)
          .lte("solicitado_em", ateIso);
        if (filtraPorVeiculo) {
          if (idsFiltrados.length === 0) aq = aq.eq("veiculo_id", "00000000-0000-0000-0000-000000000000");
          else aq = aq.in("veiculo_id", idsFiltrados);
        }
        const { data, error } = await aq;
        if (error) throw error;
        aprovacoes = (data ?? []) as never;
      }

      return { veiculos: lista, chamados: chamados ?? [], aprovacoes };
    },
  });

  /** Indicadores gerenciais do processo de 9 etapas (leitura, sem filtro de período). */
  const gerenciaQ = useQuery({
    queryKey: ["dashboard", "gerencia"],
    enabled: gerencial,
    queryFn: async () => {
      const [ops, ovs, contratos, prep, chamadosTodos, veiculosTodos] = await Promise.all([
        supabase
          .from("oportunidades")
          .select("id,codigo,cliente_nome,status_oportunidade,valor_total_proposto,valor_proposto,criado_em"),
        supabase.from("oportunidade_veiculos").select("oportunidade_id,veiculo_id"),
        supabase
          .from("chamado_contrato_info")
          .select(
            "chamado_id,oportunidade_id,enviado_assinatura_em,assinatura_vendedora_em,assinatura_compradora_em,chamados!inner(id,codigo,status,aberto_em)",
          ),
        supabase
          .from("chamado_preparacao_info")
          .select("chamado_id,data_prevista_entrega,data_conclusao_real"),
        supabase.from("chamados").select("id,tipo,status,veiculo_id,aberto_em,concluido_em,prazo_sla"),
        supabase.from("veiculos").select("id,prefixo_frota,prefixo,placa,status_veiculo"),
      ]);
      return {
        oportunidades: ops.data ?? [],
        vinculos: ovs.data ?? [],
        contratos: contratos.data ?? [],
        preparacoes: prep.data ?? [],
        chamados: chamadosTodos.data ?? [],
        veiculos: veiculosTodos.data ?? [],
      };
    },
  });

  // Etapa 10 — transferência de propriedade (prazo legal de 30 dias após a entrega).
  const transferenciasQ = useQuery({
    queryKey: ["dashboard", "transferencias"],
    enabled: gerencial,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chamado_transferencia_info")
        .select("chamado_id,prazo_limite,situacao,data_transferencia");
      if (error) throw error;
      return data ?? [];
    },
  });

  const transferencias = useMemo(() => {
    const rows = (transferenciasQ.data ?? []) as any[];
    const pendentes = rows.filter((r) => r.situacao !== "TRANSFERIDO");
    const atrasadas = pendentes.filter((r) => (diasRestantes(r.prazo_limite) ?? 1) < 0).length;
    const vencendo = pendentes.filter((r) => {
      const d = diasRestantes(r.prazo_limite);
      return d !== null && d >= 0 && d <= 15;
    }).length;
    return { total: pendentes.length, atrasadas, vencendo };
  }, [transferenciasQ.data]);

  /** Revisões de orçamento por venda: versões e variação de custo entre a v1 e a vigente. */
  const revisoesQ = useQuery({
    queryKey: ["dashboard", "revisoes-orcamento"],
    enabled: gerencial,
    queryFn: async () => {
      const [entregas, orcs] = await Promise.all([
        supabase
          .from("chamado_entrega_info")
          .select("veiculo_id,data_entrega")
          .not("data_entrega", "is", null),
        supabase
          .from("orcamentos")
          .select("id,veiculo_id,versao,valor_total,situacao_versao,status"),
      ]);
      if (entregas.error) throw entregas.error;
      if (orcs.error) throw orcs.error;
      return { entregas: entregas.data ?? [], orcamentos: orcs.data ?? [] };
    },
  });

  /** Agrupa por mês da entrega: média de versões por veículo e variação % v1 → vigente. */
  const revisoes = useMemo(() => {
    const d = revisoesQ.data;
    if (!d) return null;

    const porVeiculo = new Map<string, any[]>();
    for (const o of d.orcamentos as any[]) {
      if (!o.veiculo_id) continue;
      porVeiculo.set(o.veiculo_id, [...(porVeiculo.get(o.veiculo_id) ?? []), o]);
    }

    const meses = new Map<string, { versoes: number[]; variacoes: number[] }>();
    const vistos = new Set<string>();
    for (const e of d.entregas as any[]) {
      if (!e.veiculo_id || !e.data_entrega || vistos.has(e.veiculo_id)) continue;
      vistos.add(e.veiculo_id);
      const orcs = (porVeiculo.get(e.veiculo_id) ?? [])
        .slice()
        .sort((a, b) => Number(a.versao ?? 1) - Number(b.versao ?? 1));
      if (orcs.length === 0) continue;
      const mes = String(e.data_entrega).slice(0, 7);
      const cur = meses.get(mes) ?? { versoes: [], variacoes: [] };
      cur.versoes.push(orcs.length);
      const v1 = Number(orcs[0].valor_total ?? 0);
      const vigenteRow =
        orcs.filter((o) => o.situacao_versao === "VIGENTE").slice(-1)[0] ?? orcs[orcs.length - 1];
      const vigente = Number(vigenteRow.valor_total ?? 0);
      if (v1 > 0 && orcs.length > 1) cur.variacoes.push(((vigente - v1) / v1) * 100);
      meses.set(mes, cur);
    }

    const linhas = Array.from(meses.entries())
      .map(([mes, v]) => ({
        mes,
        vendas: v.versoes.length,
        versoes: media(v.versoes),
        comRevisao: v.variacoes.length,
        variacao: media(v.variacoes),
      }))
      .sort((a, b) => (a.mes < b.mes ? 1 : -1))
      .slice(0, 12);

    return linhas;
  }, [revisoesQ.data]);

  /** Aderência ao SLA por etapa, incluindo a revisão de orçamento. */
  const aderenciaSla = useMemo(() => {
    const chamados = (gerenciaQ.data?.chamados ?? []) as any[];
    const mapa = new Map<string, { total: number; noPrazo: number }>();
    for (const c of chamados) {
      if (c.status !== "CONCLUIDO" || !c.concluido_em || !c.prazo_sla) continue;
      const cur = mapa.get(c.tipo) ?? { total: 0, noPrazo: 0 };
      cur.total += 1;
      if (new Date(c.concluido_em).getTime() <= new Date(c.prazo_sla).getTime()) cur.noPrazo += 1;
      mapa.set(c.tipo, cur);
    }
    return Array.from(mapa.entries())
      .map(([tipo, v]) => ({
        tipo,
        label: TIPO_LABEL[tipo] ?? tipo,
        n: v.total,
        pct: v.total ? (v.noPrazo / v.total) * 100 : 0,
      }))
      .sort((a, b) => a.pct - b.pct);
  }, [gerenciaQ.data]);


  const gestao = useMemo(() => {
    const d = gerenciaQ.data;
    if (!d) return null;

    // Ciclo das 9 etapas por veículo: do primeiro chamado à última conclusão.
    const porVeiculo = new Map<string, { inicio: number; fim: number; concluidas: number }>();
    for (const c of d.chamados as any[]) {
      if (!c.veiculo_id) continue;
      const cur = porVeiculo.get(c.veiculo_id) ?? { inicio: Infinity, fim: 0, concluidas: 0 };
      cur.inicio = Math.min(cur.inicio, new Date(c.aberto_em).getTime());
      if (c.concluido_em) {
        cur.fim = Math.max(cur.fim, new Date(c.concluido_em).getTime());
        cur.concluidas += 1;
      }
      porVeiculo.set(c.veiculo_id, cur);
    }
    const ciclos = Array.from(porVeiculo.values())
      .filter((x) => x.fim > 0 && Number.isFinite(x.inicio))
      .map((x) => (x.fim - x.inicio) / 86_400_000);
    const cicloVeiculo = { n: ciclos.length, dias: media(ciclos) };

    // Ticket médio e veículos por oportunidade
    const contagemOp = new Map<string, number>();
    for (const v of d.vinculos as any[])
      contagemOp.set(v.oportunidade_id, (contagemOp.get(v.oportunidade_id) ?? 0) + 1);
    const valores = (d.oportunidades as any[])
      .map((o) => Number(o.valor_total_proposto ?? o.valor_proposto ?? 0))
      .filter((n) => Number.isFinite(n) && n > 0);
    const oportunidade = {
      n: (d.oportunidades as any[]).length,
      ticket: media(valores),
      veiculosMedia: media(Array.from(contagemOp.values())),
    };

    // Aderência à data prevista de entrega (preparação)
    const comPrevisao = (d.preparacoes as any[]).filter(
      (p) => p.data_prevista_entrega && p.data_conclusao_real,
    );
    const noPrazo = comPrevisao.filter(
      (p) => new Date(p.data_conclusao_real).getTime() <= new Date(p.data_prevista_entrega).getTime(),
    );
    const aderencia = {
      n: comPrevisao.length,
      pct: comPrevisao.length ? (noPrazo.length / comPrevisao.length) * 100 : 0,
    };

    // Contratos aguardando assinatura
    const agora = Date.now();
    const contratosPendentes = (d.contratos as any[])
      .filter(
        (c) =>
          (!c.assinatura_vendedora_em || !c.assinatura_compradora_em) &&
          c.chamados?.status !== "CANCELADO" &&
          c.chamados?.status !== "CONCLUIDO",
      )
      .map((c) => {
        const ref = c.enviado_assinatura_em ?? c.chamados?.aberto_em;
        const dias = ref ? Math.floor((agora - new Date(ref).getTime()) / 86_400_000) : 0;
        const falta = !c.assinatura_vendedora_em
          ? !c.assinatura_compradora_em
            ? "as duas assinaturas"
            : "assinatura da vendedora"
          : "assinatura da compradora";
        return { id: c.chamado_id, codigo: c.chamados?.codigo ?? "—", dias, falta };
      })
      .sort((a, b) => b.dias - a.dias);

    // Oportunidades em entrega parcial com unidades retidas
    const statusVeic = new Map((d.veiculos as any[]).map((v) => [v.id, v]));
    const parciais = (d.oportunidades as any[])
      .filter((o) => o.status_oportunidade === "ENTREGA_PARCIAL")
      .map((o) => {
        const veics = (d.vinculos as any[])
          .filter((x) => x.oportunidade_id === o.id)
          .map((x) => statusVeic.get(x.veiculo_id))
          .filter(Boolean) as any[];
        const retidos = veics.filter((v) => v.status_veiculo !== "ENTREGUE");
        const dias = Math.floor((agora - new Date(o.criado_em).getTime()) / 86_400_000);
        return {
          id: o.id,
          codigo: o.codigo,
          cliente: o.cliente_nome,
          total: veics.length,
          retidos: retidos.length,
          dias,
          lista: retidos
            .map((v) => [v.prefixo_frota ?? v.prefixo, v.placa].filter(Boolean).join(" · "))
            .join(", "),
        };
      });

    // Etapa 2A — retirada de embarcados concluída no prazo (apuração do mês corrente, meta 100%).
    const refMes = new Date();
    const iniMes = new Date(refMes.getFullYear(), refMes.getMonth(), 1).getTime();
    const embarcadosMes = (d.chamados as any[]).filter(
      (c) =>
        c.tipo === "RETIRADA_EMBARCADOS" &&
        c.status === "CONCLUIDO" &&
        c.concluido_em &&
        new Date(c.concluido_em).getTime() >= iniMes,
    );
    const embarcadosComPrazo = embarcadosMes.filter((c) => c.prazo_sla);
    const embarcadosNoPrazo = embarcadosComPrazo.filter(
      (c) => new Date(c.concluido_em).getTime() <= new Date(c.prazo_sla).getTime(),
    );
    const embarcados = {
      n: embarcadosComPrazo.length,
      pct: embarcadosComPrazo.length
        ? (embarcadosNoPrazo.length / embarcadosComPrazo.length) * 100
        : 0,
    };

    return { cicloVeiculo, oportunidade, aderencia, embarcados, contratosPendentes, parciais };
  }, [gerenciaQ.data]);

  const ind = useMemo(() => {
    const veiculos = dadosQ.data?.veiculos ?? [];
    const chamados = dadosQ.data?.chamados ?? [];
    const aprovacoes = dadosQ.data?.aprovacoes ?? [];
    const deMs = new Date(`${filtros.de}T00:00:00`).getTime();
    const ateMs = new Date(`${filtros.ate}T23:59:59`).getTime();
    const noPeriodo = (iso: string | null | undefined) => {
      if (!iso) return false;
      const t = new Date(iso).getTime();
      return t >= deMs && t <= ateMs;
    };

    // 1. Veículos por status (criados no período)
    const porStatus = new Map<string, number>();
    for (const v of veiculos) {
      if (!noPeriodo(v.created_at)) continue;
      const s = String(v.status_veiculo);
      porStatus.set(s, (porStatus.get(s) ?? 0) + 1);
    }
    const statusData = Array.from(porStatus.entries())
      .map(([status, total]) => ({ status, label: statusVeiculoLabel(status), total }))
      .sort((a, b) => b.total - a.total);

    // 2. SLA vencido por área
    const agora = Date.now();
    const vencidos = chamados.filter(
      (c) =>
        c.prazo_sla &&
        new Date(c.prazo_sla).getTime() < agora &&
        c.status !== "CONCLUIDO" &&
        c.status !== "CANCELADO",
    );
    const slaPorArea = new Map<string, number>();
    for (const c of vencidos) slaPorArea.set(c.tipo, (slaPorArea.get(c.tipo) ?? 0) + 1);
    const slaData = Array.from(slaPorArea.entries())
      .map(([tipo, total]) => ({ tipo, label: TIPO_LABEL[tipo] ?? tipo, total }))
      .sort((a, b) => b.total - a.total);

    // 3. Tempo médio de ciclo por etapa (dias)
    const cicloMap = new Map<string, number[]>();
    for (const c of chamados) {
      if (!c.concluido_em || !c.aberto_em) continue;
      const dias =
        (new Date(c.concluido_em).getTime() - new Date(c.aberto_em).getTime()) / 86_400_000;
      if (!Number.isFinite(dias) || dias < 0) continue;
      cicloMap.set(c.tipo, [...(cicloMap.get(c.tipo) ?? []), dias]);
    }
    const cicloData = Array.from(cicloMap.entries())
      .map(([tipo, arr]) => ({
        tipo,
        label: TIPO_LABEL[tipo] ?? tipo,
        dias: media(arr),
        n: arr.length,
      }))
      .sort((a, b) => b.dias - a.dias);

    // 4. Custo de preparação orçado x realizado
    const orcados = veiculos
      .map((v) => Number(v.custo_preparacao_orcado))
      .filter((valor) => Number.isFinite(valor) && valor > 0);
    const realizados = veiculos
      .map((v) => Number(v.custo_preparacao_realizado))
      .filter((valor) => Number.isFinite(valor) && valor > 0);
    const pares = veiculos
      .filter((v) => Number(v.custo_preparacao_orcado) > 0 && Number(v.custo_preparacao_realizado) > 0)
      .map((v) => ({
        orcado: Number(v.custo_preparacao_orcado),
        realizado: Number(v.custo_preparacao_realizado),
      }));
    const difs = pares.map((p) => p.realizado - p.orcado);
    const custo = {
      nOrcados: orcados.length,
      nRealizados: realizados.length,
      nPares: pares.length,
      mediaOrcado: media(orcados),
      mediaRealizado: media(realizados),
      desvioMedio: media(difs),
      desvioPadrao: desvioPadrao(difs),
    };

    // 5. Margem média das vendas ganhas no período
    const ganhas = veiculos.filter(
      (v) =>
        (v.status_veiculo === "ENTREGUE" || v.status_veiculo === "PRONTO_PARA_ENTREGA") &&
        Number(v.valor_de_venda) > 0 &&
        noPeriodo(v.updated_at),
    );
    const margens = ganhas.map((v) => {
      const venda = Number(v.valor_de_venda);
      const custoTotal =
        Number(v.preco_ata ?? 0) +
        Number(v.custo_preparacao_realizado ?? v.custo_preparacao_orcado ?? 0);
      return { valor: venda - custoTotal, pct: venda > 0 ? ((venda - custoTotal) / venda) * 100 : 0 };
    });
    const margem = {
      n: ganhas.length,
      mediaValor: media(margens.map((m) => m.valor)),
      mediaPct: media(margens.map((m) => m.pct)),
    };

    // 6. Descontos que exigiram aprovação, por alçada
    const porNivel = new Map<string, { total: number; aprovados: number; pendentes: number }>();
    for (const a of aprovacoes) {
      const cur = porNivel.get(a.nivel) ?? { total: 0, aprovados: 0, pendentes: 0 };
      cur.total += 1;
      if (a.decisao === "APROVADO") cur.aprovados += 1;
      if (a.decisao === "PENDENTE") cur.pendentes += 1;
      porNivel.set(a.nivel, cur);
    }
    const alcadaData = Array.from(porNivel.entries()).map(([nivel, v]) => ({
      nivel,
      label: NIVEL_LABEL[nivel] ?? nivel,
      ...v,
    }));

    // Fila do perfil operacional
    const fila = chamados
      .filter((c) => c.status !== "CONCLUIDO" && c.status !== "CANCELADO")
      .sort(
        (a, b) =>
          new Date(a.prazo_sla ?? a.aberto_em).getTime() -
          new Date(b.prazo_sla ?? b.aberto_em).getTime(),
      );

    return { statusData, slaData, cicloData, custo, margem, alcadaData, fila, vencidos };
  }, [dadosQ.data, filtros.de, filtros.ate]);

  if (carregandoPerfil || dadosQ.isLoading) {
    return (
      <div className="space-y-4">
        <PageHeader title="Dashboard" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-8">
      <PageHeader
        title="Dashboard"
        subtitle={
          gerencial
            ? "Visão gerencial de todos os indicadores"
            : "Sua fila de trabalho e o SLA da sua área"
        }
      />

      {/* Filtros */}
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label htmlFor="de">Período — de</Label>
            <Input
              id="de"
              type="date"
              className="mt-1 h-12"
              value={filtros.de}
              onChange={(e) => setFiltros({ ...filtros, de: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="ate">Período — até</Label>
            <Input
              id="ate"
              type="date"
              className="mt-1 h-12"
              value={filtros.ate}
              onChange={(e) => setFiltros({ ...filtros, ate: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-filial`}>Filial</Label>
            <Select
              value={filtros.filial}
              onValueChange={(v) => setFiltros({ ...filtros, filial: v })}
            >
              <SelectTrigger id={`${uid}-filial`} className="mt-1 h-12">
                <SelectValue placeholder="Todas" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as filiais</SelectItem>
                {(opcoesQ.data?.filiais ?? []).map((f) => (
                  <SelectItem key={f} value={f}>
                    {f}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor={`${uid}-responsavel`}>Responsável</Label>
            <Select
              value={filtros.responsavel}
              onValueChange={(v) => setFiltros({ ...filtros, responsavel: v })}
            >
              <SelectTrigger id={`${uid}-responsavel`} className="mt-1 h-12">
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos os responsáveis</SelectItem>
                {(opcoesQ.data?.pessoas ?? []).map((p: any) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.nome_completo || p.nome || "Sem nome"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span>
            {formatDate(filtros.de)} a {formatDate(filtros.ate)}
          </span>
          <Button
            variant="ghost"
            className="h-9"
            onClick={() =>
              setFiltros({ de: isoHoje(-90), ate: isoHoje(), filial: "todas", responsavel: "todos" })
            }
          >
            Limpar filtros
          </Button>
        </div>
      </Card>

      {/* SLA vencido — sempre visível */}
      <Card className="p-4">
        <h2 className="text-base font-bold">Chamados com SLA vencido</h2>
        <p className="text-sm text-muted-foreground">
          {gerencial ? "Agrupados por área." : "Da sua área."}
        </p>
        {ind.slaData.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">Nenhum chamado vencido no período. </p>
        ) : (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {ind.slaData.map((s) => (
              <li
                key={s.tipo}
                className="flex items-center justify-between rounded-lg border border-status-reprovado bg-status-reprovado/10 px-3 py-3"
              >
                <span className="text-sm font-semibold">{s.label}</span>
                <span className="rounded-md bg-status-reprovado px-2.5 py-1 text-sm font-black text-status-reprovado-foreground tabular-nums">
                  {s.total}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {gerencial ? (
        <>
          {/* Veículos por status */}
          <Card className="p-4">
            <h2 className="mb-3 text-base font-bold">Veículos por status</h2>
            {ind.statusData.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sem veículos no período.</p>
            ) : (
              <div style={{ height: Math.max(180, ind.statusData.length * 34) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={ind.statusData}
                    layout="vertical"
                    margin={{ left: 8, right: 24, top: 4, bottom: 4 }}
                  >
                    <CartesianGrid horizontal={false} stroke="var(--border)" />
                    <XAxis type="number" allowDecimals={false} stroke="var(--muted-foreground)" fontSize={12} />
                    <YAxis
                      type="category"
                      dataKey="label"
                      width={150}
                      stroke="var(--muted-foreground)"
                      fontSize={12}
                    />
                    <Tooltip
                      cursor={{ fill: "var(--muted)" }}
                      contentStyle={{
                        background: "var(--card)",
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                        color: "var(--card-foreground)",
                      }}
                      formatter={(v: number) => [v, "Veículos"]}
                    />
                    <Bar dataKey="total" radius={[0, 4, 4, 0]}>
                      {ind.statusData.map((d) => (
                        <Cell key={d.status} fill="var(--chart-1)" />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Ciclo médio */}
            <Card className="p-4">
              <h2 className="text-base font-bold">Tempo médio de ciclo por etapa</h2>
              <p className="text-sm text-muted-foreground">Em dias, dos chamados concluídos.</p>
              {ind.cicloData.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">Sem chamados concluídos no período.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {ind.cicloData.map((c) => {
                    const max = Math.max(...ind.cicloData.map((x) => x.dias)) || 1;
                    return (
                      <li key={c.tipo}>
                        <div className="flex items-baseline justify-between text-sm">
                          <span className="font-semibold">{c.label}</span>
                          <span className="tabular-nums">
                            {c.dias.toFixed(1)} dias{" "}
                            <span className="text-muted-foreground">({c.n})</span>
                          </span>
                        </div>
                        <div className="mt-1 h-2 rounded-full bg-muted">
                          <div
                            className="h-2 rounded-full bg-primary"
                            style={{ width: `${(c.dias / max) * 100}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            {/* Custo de preparação */}
            <Card className="p-4">
              <h2 className="text-base font-bold">Custo de preparação</h2>
              <p className="text-sm text-muted-foreground">
                {ind.custo.nOrcados} veículo(s) orçado(s) · {ind.custo.nRealizados} com custo realizado.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Metrica label="Média orçada" valor={formatBRL(ind.custo.mediaOrcado)} />
                <Metrica label="Média realizada" valor={formatBRL(ind.custo.mediaRealizado)} />
                <Metrica
                  label="Desvio médio"
                  valor={
                    ind.custo.nPares > 0
                      ? `${ind.custo.desvioMedio >= 0 ? "+" : "−"}${formatBRL(Math.abs(ind.custo.desvioMedio))}`
                      : "—"
                  }
                  destaque={ind.custo.nPares > 0 && ind.custo.desvioMedio > 0}
                />
                <Metrica
                  label="Desvio padrão"
                  valor={ind.custo.nPares > 0 ? formatBRL(ind.custo.desvioPadrao) : "—"}
                />
              </div>
            </Card>

            {/* Margem */}
            <Card className="p-4">
              <h2 className="text-base font-bold">Margem média das vendas ganhas</h2>
              <p className="text-sm text-muted-foreground">
                {ind.margem.n} venda(s) concluída(s) no período.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Metrica label="Margem média" valor={formatBRL(ind.margem.mediaValor)} />
                <Metrica label="Margem média (%)" valor={`${ind.margem.mediaPct.toFixed(1)}%`} />
              </div>
            </Card>

            {/* Alçadas */}
            <Card className="p-4">
              <h2 className="text-base font-bold">Descontos que exigiram aprovação</h2>
              <p className="text-sm text-muted-foreground">Por nível de alçada, no período.</p>
              {ind.alcadaData.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  Nenhuma solicitação de aprovação no período.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {ind.alcadaData.map((a) => (
                    <li
                      key={a.nivel}
                      className="flex items-center justify-between rounded-lg border border-border px-3 py-3"
                    >
                      <div>
                        <div className="text-sm font-semibold">{a.label}</div>
                        <div className="text-xs text-muted-foreground">
                          {a.aprovados} aprovada(s) · {a.pendentes} pendente(s)
                        </div>
                      </div>
                      <span className="text-2xl font-black tabular-nums">{a.total}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          {/* Indicadores do processo de 9 etapas */}
          <Card className="p-4">
            <h2 className="text-base font-bold">Processo de venda — indicadores</h2>
            <p className="text-sm text-muted-foreground">
              Base completa, independente do período selecionado.
            </p>
            <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Metrica
                label="Ciclo médio por veículo"
                valor={
                  gestao && gestao.cicloVeiculo.n > 0
                    ? `${gestao.cicloVeiculo.dias.toFixed(1)} dias`
                    : "—"
                }
              />
              <Metrica
                label="Aderência à data prevista"
                valor={gestao && gestao.aderencia.n > 0 ? `${gestao.aderencia.pct.toFixed(0)}%` : "—"}
              />
              <Metrica
                label="Ticket médio por oportunidade"
                valor={gestao ? formatBRL(gestao.oportunidade.ticket) : "—"}
              />
              <Metrica
                label="Veículos por oportunidade"
                valor={gestao ? gestao.oportunidade.veiculosMedia.toFixed(1) : "—"}
              />
              <Metrica
                label="Retirada de embarcados no prazo (mês · meta 100%)"
                valor={gestao && gestao.embarcados.n > 0 ? `${gestao.embarcados.pct.toFixed(0)}%` : "—"}
              />


            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Entregas conformes (% sem divergência) e nota fiscal emitida no dia da entrega ainda não
              podem ser calculadas: o registro de entrega e de emissão de NF não existe na base.
            </p>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            {/* Revisões de orçamento por veículo vendido */}
            <Card className="p-4">
              <h2 className="text-base font-bold">Revisões de orçamento por veículo</h2>
              <p className="text-sm text-muted-foreground">
                Média de versões de orçamento por veículo vendido, por mês da entrega. Sem meta.
              </p>
              {!revisoes || revisoes.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  Nenhum veículo entregue com orçamento registrado.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {revisoes.map((r) => (
                    <li
                      key={r.mes}
                      className="flex items-center justify-between rounded-lg border border-border px-3 py-3"
                    >
                      <div>
                        <div className="text-sm font-semibold">{mesLabel(r.mes)}</div>
                        <div className="text-xs text-muted-foreground">
                          {r.vendas} veículo(s) entregue(s)
                        </div>
                      </div>
                      <span className="text-2xl font-black tabular-nums">
                        {r.versoes.toFixed(2)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Variação entre versões de orçamento */}
            <Card className="p-4">
              <h2 className="text-base font-bold">Variação entre versões de orçamento</h2>
              <p className="text-sm text-muted-foreground">
                Diferença percentual entre o valor da versão 1 e o da versão vigente, por venda. Sem
                meta.
              </p>
              {!revisoes || revisoes.filter((r) => r.comRevisao > 0).length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  Nenhuma venda com mais de uma versão de orçamento.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {revisoes
                    .filter((r) => r.comRevisao > 0)
                    .map((r) => (
                      <li
                        key={r.mes}
                        className="flex items-center justify-between rounded-lg border border-border px-3 py-3"
                      >
                        <div>
                          <div className="text-sm font-semibold">{mesLabel(r.mes)}</div>
                          <div className="text-xs text-muted-foreground">
                            {r.comRevisao} venda(s) com revisão
                          </div>
                        </div>
                        <span
                          className={`text-2xl font-black tabular-nums ${
                            r.variacao > 0 ? "text-status-reprovado" : ""
                          }`}
                        >
                          {r.variacao >= 0 ? "+" : "−"}
                          {Math.abs(r.variacao).toFixed(1)}%
                        </span>
                      </li>
                    ))}
                </ul>
              )}
            </Card>
          </div>

          {/* Aderência ao SLA por etapa */}
          <Card className="p-4">
            <h2 className="text-base font-bold">Aderência ao SLA por etapa</h2>
            <p className="text-sm text-muted-foreground">
              Percentual de chamados concluídos dentro do prazo, incluindo a revisão de orçamento.
            </p>
            {aderenciaSla.length === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">
                Nenhum chamado concluído com prazo parametrizado.
              </p>
            ) : (
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {aderenciaSla.map((a) => (
                  <li
                    key={a.tipo}
                    className="flex items-center justify-between rounded-lg border border-border px-3 py-3"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{a.label}</div>
                      <div className="text-xs text-muted-foreground">{a.n} chamado(s)</div>
                    </div>
                    <span className="text-xl font-black tabular-nums">{a.pct.toFixed(0)}%</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>



          {/* Etapa 10 — transferência de propriedade */}
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold">Transferências de propriedade</h2>
                <p className="text-sm text-muted-foreground">
                  Prazo legal de 30 dias após a entrega do veículo.
                </p>
              </div>
              <Link
                to={"/transferencias" as never}
                className="text-sm font-semibold text-primary hover:underline"
              >
                Abrir painel
              </Link>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-3">
              <Metrica label="Em acompanhamento" valor={String(transferencias.total)} />
              <Metrica label="Vencendo em até 15 dias" valor={String(transferencias.vencendo)} />
              <div className="rounded-lg border border-border p-3">
                <div className="text-xs font-bold uppercase text-muted-foreground">
                  Transferências em atraso
                </div>
                <div
                  className={`mt-1 text-3xl font-black tabular-nums ${
                    transferencias.atrasadas > 0 ? "text-destructive" : ""
                  }`}
                >
                  {transferencias.atrasadas}
                </div>
              </div>
            </div>
          </Card>



          <div className="grid gap-4 lg:grid-cols-2">
            {/* Contratos aguardando assinatura */}
            <Card className="p-4">
              <h2 className="text-base font-bold">Contratos aguardando assinatura</h2>
              <p className="text-sm text-muted-foreground">Com o tempo parado desde o envio.</p>
              {!gestao || gestao.contratosPendentes.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">Nenhum contrato pendente.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {gestao.contratosPendentes.map((c) => (
                    <li key={c.id}>
                      <Link
                        to={"/chamados/$id" as never}
                        params={{ id: c.id } as never}
                        className="flex items-center justify-between rounded-lg border border-border px-3 py-3"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold">{c.codigo}</div>
                          <div className="text-xs text-muted-foreground">Falta {c.falta}</div>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-2 py-1 text-xs font-bold ${
                            c.dias > 3
                              ? "bg-status-reprovado text-status-reprovado-foreground"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {c.dias} dia(s) parado
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            {/* Entrega parcial */}
            <Card className="p-4">
              <h2 className="text-base font-bold">Oportunidades em entrega parcial</h2>
              <p className="text-sm text-muted-foreground">Com as unidades ainda retidas.</p>
              {!gestao || gestao.parciais.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  Nenhuma oportunidade em entrega parcial.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {gestao.parciais.map((o) => (
                    <li key={o.id} className="rounded-lg border border-border px-3 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold">
                            {o.codigo} · {o.cliente}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {o.retidos} de {o.total} unidade(s) retida(s)
                            {o.lista ? ` · ${o.lista}` : ""}
                          </div>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-2 py-1 text-xs font-bold ${
                            o.dias > 7
                              ? "bg-status-reprovado text-status-reprovado-foreground"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {o.dias} dia(s)
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      ) : (
        /* Visão operacional: apenas a própria fila */
        <Card className="p-4">
          <h2 className="text-base font-bold">Minha fila</h2>
          <p className="text-sm text-muted-foreground">
            Chamados em aberto da sua área no período selecionado.
          </p>
          {ind.fila.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Nenhum chamado em aberto.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {ind.fila.map((c) => {
                const vencido =
                  !!c.prazo_sla && new Date(c.prazo_sla).getTime() < Date.now();
                return (
                  <li key={c.id}>
                    <Link
                      to={"/chamados/$id" as never}
                      params={{ id: c.id } as never}
                      className="flex items-center justify-between rounded-lg border border-border px-3 py-3"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold">
                          {c.codigo} · {TIPO_LABEL[c.tipo] ?? c.tipo}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {CHAMADO_STATUS_LABEL[c.status] ?? c.status} · aberto em{" "}
                          {formatDate(c.aberto_em)}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 rounded-md px-2 py-1 text-xs font-bold ${
                          vencido
                            ? "bg-status-reprovado text-status-reprovado-foreground"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {vencido ? "Vencido" : "No prazo"}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}

function Metrica({
  label,
  valor,
  destaque,
}: {
  label: string;
  valor: string;
  destaque?: boolean;
}) {
  return (
    <div className="rounded-lg border border-border p-3">
      <div className="text-xs font-bold uppercase text-muted-foreground">{label}</div>
      <div
        className={`mt-1 text-lg font-black tabular-nums ${destaque ? "text-status-reprovado" : ""}`}
      >
        {valor}
      </div>
    </div>
  );
}

/** "2026-08" → "ago/2026". */
function mesLabel(mes: string): string {
  const [ano, m] = mes.split("-");
  const nomes = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${nomes[Number(m) - 1] ?? m}/${ano}`;
}
