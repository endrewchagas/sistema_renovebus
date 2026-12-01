import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { DocumentoVeiculo } from "@/components/documento-veiculo";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { listarDocumentosVeiculo } from "@/lib/documento-veiculo";
import { useProfile } from "@/hooks/use-profile";
import { CheckCircle2, Circle, Lock, Loader2, ChevronDown } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  CHAMADO_STATUS_LABEL,
  MOTIVO_PREPARACAO_BLOQUEADA,
  MOTIVO_CONTRATO_BLOQUEADO,
  MOTIVO_DOCUMENTO_PENDENTE,
} from "@/lib/trilhas";
import { ETAPAS, AREA_ROTULO } from "@/lib/etapas";
import { invalidarProcesso } from "@/lib/invalidar";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

type Tipo =
  | "ORCAMENTO"
  | "DOCUMENTACAO"
  | "MULTAS_DEBITOS"
  | "FINANCEIRO"
  | "PREPARACAO"
  | "CONTRATO"
  | "NOTA_FISCAL"
  | "ENTREGA"
  | "RETIRADA_EMBARCADOS"
  | "ENTREGA_POSVENDA";

interface ChamadoRow {
  id: string;
  codigo: string;
  tipo: string;
  status: string;
  aberto_em: string;
  concluido_em: string | null;
  responsavel_id: string | null;
}

/** Percurso formal do processo: derivado da fonte única em src/lib/etapas.ts. */
interface EtapaPercurso {
  numero: string;
  rotulo: string;
  area: string;
  /** Tipo de chamado correspondente; null quando a etapa não gera chamado. */
  tipo: Tipo | null;
}

const PERCURSO: EtapaPercurso[] = ETAPAS.map((e) => ({
  numero: e.numeroRotulo ?? String(e.numero),
  rotulo: e.rotulo,
  area: AREA_ROTULO[e.area],
  tipo: (e.tipoChamado as Tipo | null) ?? null,
}));


/** Tipos que o Comercial pode acionar diretamente por esta tela. */
const ACIONAVEIS: Tipo[] = [
  "DOCUMENTACAO",
  "MULTAS_DEBITOS",
  "FINANCEIRO",
  "PREPARACAO",
  "CONTRATO",
  "NOTA_FISCAL",
  "ENTREGA",
];

/** Acionamentos que dependem apenas de o valor de venda já estar definido. */
const ACIONAVEIS_INICIAIS: Tipo[] = ["DOCUMENTACAO", "MULTAS_DEBITOS", "FINANCEIRO", "PREPARACAO"];

type Situacao = "CONCLUIDA" | "EM_ANDAMENTO" | "DISPONIVEL" | "BLOQUEADA" | "NAO_INICIADA";

const SITUACAO_LABEL: Record<Situacao, string> = {
  CONCLUIDA: "Concluída",
  EM_ANDAMENTO: "Em andamento",
  DISPONIVEL: "Disponível",
  BLOQUEADA: "Bloqueada",
  NAO_INICIADA: "Não iniciada",
};

const SITUACAO_CLASSE: Record<Situacao, string> = {
  CONCLUIDA: "bg-status-aprovado text-status-aprovado-foreground",
  EM_ANDAMENTO: "bg-status-analise text-status-analise-foreground",
  DISPONIVEL: "bg-status-emitido text-status-emitido-foreground",
  BLOQUEADA: "bg-status-aguardando text-status-aguardando-foreground",
  NAO_INICIADA: "bg-muted text-foreground",
};

/**
 * Percurso das 10 etapas do processo de venda de um veículo.
 * Componente único: usado na ficha do veículo e nos painéis do Comercial,
 * do Gerente Comercial e do Administrador.
 */
export function TrilhasParalelas({
  veiculoId,
  statusVeiculo,
}: {
  veiculoId: string;
  statusVeiculo?: string | null;
}) {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const [busy, setBusy] = useState<string | null>(null);
  const [anexoAberto, setAnexoAberto] = useState(false);

  /** Antes de "Em negociação" o valor de venda ainda não foi definido/aprovado. */
  const antesDaNegociacao =
    statusVeiculo === "DISPONIVEL" ||
    statusVeiculo === "EM_ORCAMENTO" ||
    statusVeiculo === "ORCAMENTO_CONCLUIDO" ||
    statusVeiculo === "AGUARDANDO_APROVACAO";
  const motivoAntesNegociacao =
    statusVeiculo === "AGUARDANDO_APROVACAO"
      ? "Aguardando decisão da aprovação de desconto para liberar o acionamento das áreas."
      : "Defina o cliente e o valor de venda na Análise de preço para liberar o acionamento das áreas.";

  const podeAcionar =
    profile?.perfil === "comercial" ||
    profile?.perfil === "gerente_comercial" ||
    profile?.perfil === "administrador";

  // O documento do veículo (CRLV) é pré-requisito de Documentação e Multas e débitos.
  const documento = useQuery({
    queryKey: ["veiculo", veiculoId, "documentos"],
    queryFn: () => listarDocumentosVeiculo(veiculoId),
  });
  const temDocumento = (documento.data?.length ?? 0) > 0;

  const q = useQuery({
    queryKey: ["veiculo", veiculoId, "trilhas"],
    queryFn: async () => {
      // O veículo pode estar vinculado a mais de uma oportunidade (inclusive canceladas).
      // Escolha determinística: oportunidade ativa mais recente; se não houver ativa, a mais recente.
      const { data: ovs } = await supabase
        .from("oportunidade_veiculos")
        .select(
          "oportunidade_id,oportunidades(status_oportunidade,cliente_id,cliente_nome,valor_proposto,valor_total_proposto,criado_em)",
        )
        .eq("veiculo_id", veiculoId);
      const INATIVAS = ["CANCELADA", "PERDIDA"];
      const ordenadas = [...((ovs ?? []) as any[])].sort((a, b) => {
        const sa = a?.oportunidades?.status_oportunidade as string | undefined;
        const sb = b?.oportunidades?.status_oportunidade as string | undefined;
        const ativaA = sa && !INATIVAS.includes(sa) ? 0 : 1;
        const ativaB = sb && !INATIVAS.includes(sb) ? 0 : 1;
        if (ativaA !== ativaB) return ativaA - ativaB;
        const da = new Date(a?.oportunidades?.criado_em ?? 0).getTime();
        const db = new Date(b?.oportunidades?.criado_em ?? 0).getTime();
        if (db !== da) return db - da;
        return String(a?.oportunidade_id ?? "").localeCompare(String(b?.oportunidade_id ?? ""));
      });
      const ov = ordenadas[0] ?? null;
      const oportunidadeId = ov?.oportunidade_id ?? null;
      const oport = (ov as any)?.oportunidades ?? null;

      const colunas = "id,codigo,tipo,status,aberto_em,concluido_em,responsavel_id";
      const [doVeiculo, daOportunidade] = await Promise.all([
        supabase
          .from("chamados")
          .select(colunas)
          .eq("veiculo_id", veiculoId)
          .order("aberto_em", { ascending: false }),
        oportunidadeId
          ? supabase
              .from("chamados")
              .select(colunas)
              .eq("oportunidade_id", oportunidadeId)
              .order("aberto_em", { ascending: false })
          : Promise.resolve({ data: [] as ChamadoRow[] }),
      ]);

      const mapa = new Map<string, ChamadoRow>();
      [
        ...((doVeiculo.data ?? []) as ChamadoRow[]),
        ...((daOportunidade.data ?? []) as ChamadoRow[]),
      ].forEach((r) => mapa.set(r.id, r));
      const rows = Array.from(mapa.values());

      const [quit, pagamento, contrato, pessoas] = await Promise.all([
        (async () => {
          let query = supabase.from("recebimentos").select("id").eq("tipo", "QUITACAO");
          query = oportunidadeId
            ? query.or(`oportunidade_id.eq.${oportunidadeId},veiculo_id.eq.${veiculoId}`)
            : query.eq("veiculo_id", veiculoId);
          return await query;
        })(),
        // Sinal OU quitação liberam a etapa 6 (Contrato).
        (async () => {
          let query = supabase.from("recebimentos").select("id").in("tipo", ["SINAL", "QUITACAO"]);
          query = oportunidadeId
            ? query.or(`oportunidade_id.eq.${oportunidadeId},veiculo_id.eq.${veiculoId}`)
            : query.eq("veiculo_id", veiculoId);
          return await query;
        })(),
        rows.length
          ? supabase
              .from("chamado_contrato_info")
              .select("chamado_id,assinatura_vendedora_em,assinatura_compradora_em")
              .in(
                "chamado_id",
                rows.map((r) => r.id),
              )
          : Promise.resolve({ data: [] as any[] }),
        (async () => {
          const ids = Array.from(
            new Set(rows.map((r) => r.responsavel_id).filter(Boolean) as string[]),
          );
          if (ids.length === 0) return { data: [] as any[] };
          return await supabase.from("profiles").select("id,nome_completo,nome").in("id", ids);
        })(),
      ]);

      const nomes: Record<string, string> = {};
      (pessoas.data ?? []).forEach((p: any) => {
        nomes[p.id] = p.nome_completo || p.nome || "—";
      });

      const info = (contrato.data ?? [])[0] as any | undefined;

      return {
        rows,
        oportunidadeId,
        // Critério idêntico ao da RPC public.abrir_chamado_area (ramo CONTRATO):
        // cliente = cliente_id preenchido OU cliente_nome não vazio; valor = COALESCE(valor_total_proposto, valor_proposto) > 0.
        // Manter os dois sempre iguais.
        clienteDefinido:
          (!!oport?.cliente_id || String(oport?.cliente_nome ?? "").trim() !== "") &&
          Number(oport?.valor_total_proposto ?? oport?.valor_proposto ?? 0) > 0,
        statusOportunidade: (oport?.status_oportunidade as string | undefined) ?? null,
        quitacaoOk: (quit.data ?? []).length > 0,
        pagamentoOk: (pagamento.data ?? []).length > 0,
        contratoAssinado: !!info?.assinatura_vendedora_em && !!info?.assinatura_compradora_em,
        nomes,
      };
    },
  });

  const rows = q.data?.rows ?? [];
  const porTipo = (t: Tipo) => rows.find((r) => r.tipo === t && r.status !== "CANCELADO");
  const concluido = (t: Tipo) => porTipo(t)?.status === "CONCLUIDO";
  const quitacaoOk = q.data?.quitacaoOk ?? false;
  const pagamentoOk = q.data?.pagamentoOk ?? false;
  const contratoAssinado = q.data?.contratoAssinado ?? false;
  const clienteDefinido = q.data?.clienteDefinido ?? false;

  // Condições do lote (oportunidade)
  const faltamLote: string[] = [];
  if (!quitacaoOk || !concluido("FINANCEIRO"))
    faltamLote.push("quitação integral confirmada pelo Financeiro");
  if (!concluido("CONTRATO")) faltamLote.push("contrato concluído");

  // Condições da unidade (veículo)
  const faltamUnidade: string[] = [];
  if (!concluido("DOCUMENTACAO")) faltamUnidade.push("documentação concluída");
  if (!concluido("MULTAS_DEBITOS")) faltamUnidade.push("multas e débitos concluídos");
  if (!concluido("PREPARACAO")) faltamUnidade.push("preparação concluída");
  // Espelha public.tem_embarcados_retirados, usada por abrir_chamado_area e avaliar_gate_liberacao.
  if (!concluido("RETIRADA_EMBARCADOS")) faltamUnidade.push("Retirada de embarcados pendente");

  const gateAberto = faltamLote.length === 0 && faltamUnidade.length === 0;
  const nfEmitida = concluido("NOTA_FISCAL");
  const negociacaoOk = !antesDaNegociacao;

  /** Etapa bloqueada por falta do documento do veículo (CRLV). */
  function faltaDocumento(t: Tipo | null): boolean {
    return (
      (t === "DOCUMENTACAO" || t === "MULTAS_DEBITOS") && !documento.isLoading && !temDocumento
    );
  }

  function bloqueioDe(t: Tipo | null): string | null {
    if (t === null) return null;
    if (antesDaNegociacao && ACIONAVEIS_INICIAIS.includes(t)) return motivoAntesNegociacao;
    // Texto idêntico ao da RPC public.abrir_chamado_area.
    if (faltaDocumento(t)) return MOTIVO_DOCUMENTO_PENDENTE;
    if (t === "PREPARACAO" && !quitacaoOk) return MOTIVO_PREPARACAO_BLOQUEADA;
    if (t === "CONTRATO" && !clienteDefinido)
      return "Defina o cliente e o valor na análise de preço antes de gerar o contrato.";
    if (t === "CONTRATO" && !pagamentoOk) return MOTIVO_CONTRATO_BLOQUEADO;
    if (t === "NOTA_FISCAL" && !gateAberto) {
      const partes: string[] = [];
      if (faltamLote.length) partes.push(`do lote: ${faltamLote.join(", ")}`);
      if (faltamUnidade.length) partes.push(`desta unidade: ${faltamUnidade.join(", ")}`);
      return `Nota fiscal bloqueada — falta ${partes.join("; ")}.`;
    }
    if (t === "ENTREGA" && !nfEmitida)
      return "Entrega bloqueada — a nota fiscal desta unidade ainda não foi emitida.";
    if (t === "ENTREGA_POSVENDA" && !concluido("ENTREGA"))
      return "A transferência de propriedade abre automaticamente após a entrega do veículo.";
    return null;
  }

  function situacaoDe(etapa: EtapaPercurso): { situacao: Situacao; motivo: string | null } {
    // Etapa 2 não gera chamado: é concluída quando cliente e valor estão definidos.
    if (etapa.tipo === null) {
      if (negociacaoOk && clienteDefinido) return { situacao: "CONCLUIDA", motivo: null };
      if (statusVeiculo === "AGUARDANDO_APROVACAO")
        return { situacao: "BLOQUEADA", motivo: motivoAntesNegociacao };
      return { situacao: "DISPONIVEL", motivo: null };
    }
    const c = porTipo(etapa.tipo);
    if (c?.status === "CONCLUIDO") return { situacao: "CONCLUIDA", motivo: null };
    if (c) return { situacao: "EM_ANDAMENTO", motivo: null };
    const motivo = bloqueioDe(etapa.tipo);
    if (motivo) return { situacao: "BLOQUEADA", motivo };
    if (ACIONAVEIS.includes(etapa.tipo)) return { situacao: "DISPONIVEL", motivo: null };
    return { situacao: "NAO_INICIADA", motivo: null };
  }

  async function acionar(tipo: Tipo) {
    setBusy(tipo);
    const { error } = await supabase.rpc("abrir_chamado_area" as any, {
      p_veiculo: veiculoId,
      p_tipo: tipo,
      p_observacoes: null,
    });
    setBusy(null);
    if (error) return toast.error(error.message);
    toast.success("Chamado aberto para a área.");
    invalidarProcesso(qc);
  }

  const avaliadas = PERCURSO.map((etapa) => ({ etapa, ...situacaoDe(etapa) }));
  const concluidas = avaliadas.filter((a) => a.situacao === "CONCLUIDA").length;

  // Agrupamentos de leitura (não alteram regra de negócio):
  // 1) concluídas que vêm ANTES da primeira etapa não concluída;
  // 2) bloqueadas que vêm DEPOIS da primeira bloqueada.
  const idxPrimeiraNaoConcluida = avaliadas.findIndex((a) => a.situacao !== "CONCLUIDA");
  const fimConcluidasIniciais =
    idxPrimeiraNaoConcluida === -1 ? avaliadas.length : idxPrimeiraNaoConcluida;
  const concluidasIniciais = avaliadas.slice(0, fimConcluidasIniciais);
  const restantes = avaliadas.slice(fimConcluidasIniciais);

  const idxPrimeiraBloqueada = restantes.findIndex((a) => a.situacao === "BLOQUEADA");
  const bloqueadasDistantes = restantes.filter(
    (a, i) => a.situacao === "BLOQUEADA" && idxPrimeiraBloqueada !== -1 && i > idxPrimeiraBloqueada,
  );
  const idxPrimeiraDistante = restantes.findIndex((a) => bloqueadasDistantes.includes(a));
  const idxDestaque = restantes.findIndex((a) => a.situacao === "DISPONIVEL");

  function renderEtapa(
    item: { etapa: EtapaPercurso; situacao: Situacao; motivo: string | null },
    destacada = false,
  ) {
    const { etapa, situacao, motivo } = item;
    const c = etapa.tipo ? porTipo(etapa.tipo) : undefined;
    const quem = c?.responsavel_id ? q.data?.nomes[c.responsavel_id] : null;
    return (
      <li
        key={etapa.numero}
        className={cn(
          "rounded-lg border border-border p-3",
          situacao === "CONCLUIDA" && "bg-muted/40",
          destacada && "border-2 border-primary",
        )}
      >
        <div className="flex flex-wrap items-start gap-3">
          <span
            className={cn(
              "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums",
              situacao === "CONCLUIDA"
                ? "bg-status-aprovado text-status-aprovado-foreground"
                : "bg-secondary text-secondary-foreground",
            )}
            aria-hidden
          >
            {etapa.numero}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold">{etapa.rotulo}</span>
              <span className="text-xs text-muted-foreground">· {etapa.area}</span>
              <span
                className={cn(
                  "rounded-md px-2 py-0.5 text-xs font-semibold",
                  SITUACAO_CLASSE[situacao],
                )}
              >
                {SITUACAO_LABEL[situacao]}
              </span>
              {situacao === "CONCLUIDA" ? (
                <CheckCircle2 className="h-4 w-4 text-status-aprovado" aria-hidden />
              ) : situacao === "BLOQUEADA" ? (
                <Lock className="h-4 w-4 text-muted-foreground" aria-hidden />
              ) : situacao === "EM_ANDAMENTO" ? (
                <Loader2 className="h-4 w-4 text-muted-foreground" aria-hidden />
              ) : (
                <Circle className="h-4 w-4 text-muted-foreground" aria-hidden />
              )}
            </div>

            <div className="mt-1 text-xs text-muted-foreground">
              {c
                ? `${c.codigo} · ${CHAMADO_STATUS_LABEL[c.status] ?? c.status}`
                : etapa.tipo === null
                  ? "Definição de cliente, valor e alçada"
                  : "Ainda não solicitado"}
              {situacao === "CONCLUIDA" && c?.concluido_em
                ? ` · concluída em ${formatDate(c.concluido_em)}${quem ? ` por ${quem}` : ""}`
                : ""}
            </div>

            {situacao === "BLOQUEADA" && motivo && (
              <p className="mt-1 text-xs font-medium text-status-aguardando">{motivo}</p>
            )}
          </div>

          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
            {etapa.tipo === null && (
              <Button asChild variant="outline" className="h-11 w-full sm:w-auto">
                <Link to={"/analise-preco/$id" as never} params={{ id: veiculoId } as never}>
                  Análise de preço
                </Link>
              </Button>
            )}
            {c && (
              <Button asChild variant="outline" className="h-11 w-full sm:w-auto">
                <Link to={"/chamados/$id" as never} params={{ id: c.id } as never}>
                  Abrir chamado
                </Link>
              </Button>
            )}
            {!c && etapa.tipo && podeAcionar && ACIONAVEIS.includes(etapa.tipo) && (
              <span title={motivo ?? undefined} className="inline-flex w-full sm:w-auto">
                <Button
                  className="h-11 w-full sm:w-auto"
                  disabled={situacao === "BLOQUEADA" || busy !== null}
                  onClick={() => acionar(etapa.tipo as Tipo)}
                >
                  {busy === etapa.tipo ? "Acionando…" : "Acionar"}
                </Button>
              </span>
            )}
            {!c && podeAcionar && situacao === "BLOQUEADA" && faltaDocumento(etapa.tipo) && (
              <Button
                variant="outline"
                className="h-11 w-full sm:w-auto"
                onClick={() => setAnexoAberto(true)}
              >
                Anexar documento
              </Button>
            )}
          </div>
        </div>
      </li>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-bold">Percurso do processo — 10 etapas</h3>
            <p className="text-sm text-muted-foreground">
              Situação de cada etapa deste veículo, na ordem do processo.
            </p>
          </div>
          <span className="text-sm font-semibold tabular-nums">
            {concluidas} de {PERCURSO.length} concluídas
          </span>
        </div>

        <ol className="space-y-2">
          {concluidasIniciais.length > 0 && (
            <li>
              <BlocoRecolhivel
                titulo={`${concluidasIniciais.length} ${concluidasIniciais.length === 1 ? "etapa concluída" : "etapas concluídas"}`}
                resumo={concluidasIniciais
                  .map((a) => `${a.etapa.numero} ${a.etapa.rotulo}`)
                  .join(" · ")}
              >
                <ol className="mt-2 space-y-2">{concluidasIniciais.map((a) => renderEtapa(a))}</ol>
              </BlocoRecolhivel>
            </li>
          )}

          {restantes.map((a, i) => {
            if (bloqueadasDistantes.includes(a)) {
              if (i !== idxPrimeiraDistante) return null;
              return (
                <li key="bloqueadas-distantes">
                  <BlocoRecolhivel
                    titulo={`${bloqueadasDistantes.length} ${bloqueadasDistantes.length === 1 ? "etapa seguinte bloqueada" : "etapas seguintes bloqueadas"}`}
                    resumo={bloqueadasDistantes
                      .map((b) => `${b.etapa.numero} ${b.etapa.rotulo}`)
                      .join(" · ")}
                  >
                    <ol className="mt-2 space-y-2">
                      {bloqueadasDistantes.map((b) => renderEtapa(b))}
                    </ol>
                  </BlocoRecolhivel>
                </li>
              );
            }
            return renderEtapa(a, i === idxDestaque);
          })}
        </ol>
      </Card>


      <Card className="p-4">
        <h3 className="mb-1 text-base font-bold">Gate de liberação desta unidade</h3>
        <p className="mb-3 text-sm text-muted-foreground">
          O veículo só fica <strong>Pronto para entrega</strong> quando as condições do lote e as
          condições da unidade estiverem cumpridas.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-2 text-xs font-bold uppercase text-muted-foreground">Do lote</div>
            <ul className="space-y-2">
              <Condicao
                ok={quitacaoOk && concluido("FINANCEIRO")}
                texto="Quitação integral confirmada"
              />
              <Condicao ok={concluido("CONTRATO") || contratoAssinado} texto="Contrato assinado" />
            </ul>
          </div>
          <div>
            <div className="mb-2 text-xs font-bold uppercase text-muted-foreground">
              Desta unidade
            </div>
            <ul className="space-y-2">
              <Condicao ok={concluido("DOCUMENTACAO")} texto="Documentação concluída" />
              <Condicao ok={concluido("MULTAS_DEBITOS")} texto="Multas e débitos concluídos" />
              <Condicao ok={concluido("PREPARACAO")} texto="Preparação concluída" />
            </ul>
          </div>
        </div>

        {gateAberto ? (
          <p className="mt-3 rounded-md bg-status-aprovado px-3 py-2 text-sm font-semibold text-status-aprovado-foreground">
            Gate aberto — unidade liberada para emissão de nota fiscal e entrega.
          </p>
        ) : (
          <p className="mt-3 text-sm text-muted-foreground">
            Gate fechado — falta{" "}
            {[
              faltamLote.length ? `do lote: ${faltamLote.join(", ")}` : null,
              faltamUnidade.length ? `desta unidade: ${faltamUnidade.join(", ")}` : null,
            ]
              .filter(Boolean)
              .join("; ")}
            .
          </p>
        )}

        <div className="mt-3">
          <Button asChild variant="outline" className="h-11">
            <Link to={"/veiculos/$id/linha-do-tempo" as never} params={{ id: veiculoId } as never}>
              Ver linha do tempo do veículo
            </Link>
          </Button>
        </div>
      </Card>

      <Dialog
        open={anexoAberto}
        onOpenChange={(v) => {
          setAnexoAberto(v);
          // Ao fechar, garante que as etapas 3 e 4 releiam o documento sem refresh manual.
          if (!v) void qc.invalidateQueries({ queryKey: ["veiculo", veiculoId, "documentos"] });
        }}
      >
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Documento do veículo (CRLV)</DialogTitle>
            <DialogDescription>
              Anexe o documento para liberar as etapas de Documentação e Multas e débitos.
            </DialogDescription>
          </DialogHeader>
          <DocumentoVeiculo veiculoId={veiculoId} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Condicao({ ok, texto }: { ok: boolean; texto: string }) {
  return (
    <li className="flex items-center gap-2 text-sm">
      {ok ? (
        <CheckCircle2 className="h-5 w-5 shrink-0 text-status-aprovado" aria-hidden />
      ) : (
        <Circle className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
      )}
      <span className={ok ? "font-semibold" : ""}>{texto}</span>
      <span className="text-muted-foreground">{ok ? "— cumprida" : "— pendente"}</span>
    </li>
  );
}

/** Bloco recolhível de etapas agrupadas — fechado por padrão em todas as larguras. */
function BlocoRecolhivel({
  titulo,
  resumo,
  children,
}: {
  titulo: string;
  resumo: string;
  children: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <Collapsible open={aberto} onOpenChange={setAberto}>
      <CollapsibleTrigger className="flex w-full items-center gap-3 rounded-lg border border-border bg-muted/40 p-3 text-left">
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 transition-transform", aberto && "rotate-180")}
          aria-hidden
        />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold">{titulo}</span>
          <span className="block truncate text-xs text-muted-foreground">{resumo}</span>
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent>{children}</CollapsibleContent>
    </Collapsible>
  );
}
