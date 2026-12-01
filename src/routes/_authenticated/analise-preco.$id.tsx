import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/use-profile";
import { useNomeVendedorLogado } from "@/hooks/use-vendedor-nome";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBRL } from "@/lib/format";
import {
  calcularPrecoSugerido,
  custoPreparacaoTotal,
  descricaoPrecoSugerido,
} from "@/lib/preco-sugerido";
import { cn } from "@/lib/utils";
import { invalidarProcesso } from "@/lib/invalidar";
import { LogisticaEntrega } from "@/components/logistica-entrega";


export const Route = createFileRoute("/_authenticated/analise-preco/$id")({
  head: () => ({
    meta: [
      { title: "Análise de preço — Workflow de Vendas" },
      { name: "description", content: "Compare preço de ata, custo de preparação e margem antes de propor o valor ao cliente." },
      { property: "og:title", content: "Análise de preço" },
      { property: "og:description", content: "Simulação de margem e alçada de desconto na venda do veículo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AnalisePreco,
});

const PERFIL_NIVEL: Record<string, string> = {
  comercial: "COMERCIAL",
  gerente_comercial: "GERENTE_COMERCIAL",
  administrador: "DIRETORIA",
  diretoria: "DIRETORIA",
};

function parseValor(s: string): number {
  const n = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

function AnalisePreco() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const nomeVendedor = useNomeVendedorLogado();
  const [valorStr, setValorStr] = useState("");
  const [clienteId, setClienteId] = useState("");
  const [justificativa, setJustificativa] = useState("");

  const veiculoQ = useQuery({
    queryKey: ["analise-preco", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("veiculos_seg")
        .select(
          "id,prefixo_frota,prefixo,placa,modelo,marca,status_veiculo,preco_ata,custo_manutencao_orcado,custo_comercial_orcado,custo_preparacao_orcado,preco_sugerido_venda,valor_de_venda,preco_orcamento_id",
        )
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  /** Versões de orçamento do veículo, para detectar custo revisado após o preço. */
  const versoesQ = useQuery({
    queryKey: ["analise-preco", id, "versoes-orcamento"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orcamentos")
        .select("id,versao,situacao_versao,status,valor_total")
        .eq("veiculo_id", id)
        .order("versao", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });


  const alcadasQ = useQuery({
    queryKey: ["config-alcadas"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("config_alcadas")
        .select("nivel,desconto_maximo_percentual");
      if (error) throw error;
      return data ?? [];
    },
  });

  const clientesQ = useQuery({
    queryKey: ["analise-preco", "clientes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clientes")
        .select("id,nome,documento,tipo_cliente")
        .order("nome");
      if (error) throw error;
      return data ?? [];
    },
  });

  const pendenteQ = useQuery({
    queryKey: ["analise-preco", id, "aprovacao-pendente"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("aprovacoes")
        .select("id,nivel,decisao,justificativa,valor_proposto,desconto_percentual,solicitado_em")
        .eq("veiculo_id", id)
        .eq("decisao", "PENDENTE")
        .is("invalidada_em", null)

        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  /** Chamado de orçamento concluído do veículo, para consultar o detalhamento. */
  const chamadoOrcamentoQ = useQuery({
    queryKey: ["analise-preco", id, "chamado-orcamento"],
    queryFn: async () => {
      const { data } = await supabase
        .from("chamados")
        .select("id,concluido_em")
        .eq("veiculo_id", id)
        .eq("tipo", "ORCAMENTO")
        .eq("status", "CONCLUIDO")
        .order("concluido_em", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data;
    },
  });


  const v = veiculoQ.data;
  const ata = Number(v?.preco_ata ?? 0);
  const custoManutencao = Number(v?.custo_manutencao_orcado ?? 0);
  const custoComercial = Number(v?.custo_comercial_orcado ?? 0);
  const base = { precoAta: ata, custoManutencao, custoComercial };
  const custoPreparacao = custoPreparacaoTotal(base);
  const sugerido = calcularPrecoSugerido(base);
  const valor = parseValor(valorStr);
  const temValor = valorStr.trim() !== "" && valor > 0;

  const margem = temValor ? valor - custoPreparacao - ata : 0;
  const margemPct = temValor && valor > 0 ? (margem / valor) * 100 : 0;
  const descontoPct = temValor && sugerido > 0 ? ((sugerido - valor) / sugerido) * 100 : 0;


  const limite = useMemo(() => {
    const nivel = PERFIL_NIVEL[profile?.perfil ?? ""] ?? "COMERCIAL";
    const row = (alcadasQ.data ?? []).find((a: any) => a.nivel === nivel);
    return Number(row?.desconto_maximo_percentual ?? 0);
  }, [alcadasQ.data, profile?.perfil]);

  const precisaAprovacao = temValor && descontoPct > limite;
  const pendente = pendenteQ.data;

  /** Custo revisado depois do preço: a aprovação anterior não vale mais. */
  const custoRevisado = useMemo(() => {
    const versoes = versoesQ.data ?? [];
    const vigente = versoes.find(
      (o: any) => o.situacao_versao === "VIGENTE" && o.status === "CONCLUIDO",
    );
    if (!vigente || !v || Number(v.valor_de_venda ?? 0) <= 0) return null;
    if (v.preco_orcamento_id === vigente.id) return null;
    const anterior = versoes.find((o: any) => o.id === v.preco_orcamento_id);
    return {
      versaoAnterior: anterior?.versao ?? null,
      versaoNova: vigente.versao,
      totalAnterior: Number(anterior?.valor_total ?? 0),
      totalNovo: Number(vigente.valor_total ?? 0),
    };
  }, [versoesQ.data, v]);


  const podeComercial =
    profile?.perfil === "comercial" ||
    profile?.perfil === "gerente_comercial" ||
    profile?.perfil === "administrador";

  const proporM = useMutation({
    mutationFn: async () => {
      const nomeCliente =
        (clientesQ.data ?? []).find((c: any) => c.id === clienteId)?.nome ?? null;

      // 1) Toda venda pertence a uma oportunidade — cria ou reaproveita a do veículo.
      const { data: oportId, error: eOport } = await supabase.rpc(
        "garantir_oportunidade" as any,
        { p_veiculo: id, p_cliente: clienteId },
      );
      if (eOport) throw eOport;

      // 2) Preço, desconto e alçada do veículo (regra existente).
      const { data, error } = await supabase.rpc("propor_valor_venda" as any, {
        p_veiculo: id,
        p_valor: valor,
        p_cliente: nomeCliente,
        p_justificativa: justificativa.trim() || null,
      });
      if (error) throw error;

      // 3) Espelha o valor na oportunidade.
      const oportunidadeId = oportId as unknown as string;
      await supabase
        .from("oportunidade_veiculos")
        .update({ valor_individual: valor })
        .eq("oportunidade_id", oportunidadeId)
        .eq("veiculo_id", id);

      const { data: itens } = await supabase
        .from("oportunidade_veiculos")
        .select("valor_individual")
        .eq("oportunidade_id", oportunidadeId);
      const total = (itens ?? []).reduce(
        (acc: number, it: any) => acc + Number(it.valor_individual ?? 0),
        0,
      );

      await supabase
        .from("oportunidades")
        .update({
          valor_total_proposto: total,
          valor_proposto: total,
          desconto_percentual: Number((data as any)?.desconto ?? 0),
          status_oportunidade: (data as any)?.aprovacao_necessaria ? "EM_APROVACAO" : "ABERTA",
        })
        .eq("id", oportunidadeId);

      return data as any;
    },
    onSuccess: (data) => {
      if (data?.aprovacao_necessaria) {
        toast.success(
          `Aprovação solicitada ao nível ${data.nivel === "DIRETORIA" ? "Diretoria" : "Gerente Comercial"}.`,
        );
      } else {
        toast.success("Valor confirmado dentro da sua alçada. Oportunidade atualizada.");
      }
      setJustificativa("");
      invalidarProcesso(qc);
    },
    onError: (e: any) => toast.error(e.message ?? "Não foi possível registrar a proposta."),
  });

  if (veiculoQ.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }
  if (!v) return <p className="text-sm text-muted-foreground">Veículo não encontrado.</p>;

  const titulo = `${v.prefixo_frota ?? v.prefixo ?? "—"} · ${v.placa ?? "sem placa"}`;

  return (
    <div className="space-y-4">
      <PageHeader
        back
        title="Análise de preço"
        subtitle={`${titulo}${v.modelo ? ` · ${v.modelo}` : ""}`}
        fallbackTo="/minha-carteira"
      />

      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Destaque label="Preço de ata" valor={formatBRL(ata)} />
          <Destaque label="Custo de manutenção orçado" valor={formatBRL(custoManutencao)} />
          <Destaque label="Custo comercial orçado" valor={formatBRL(custoComercial)} />
          <Destaque label="Custo de preparação total" valor={formatBRL(custoPreparacao)} />
          <Destaque label="Preço sugerido de venda" valor={formatBRL(sugerido)} forte />
          <Destaque
            label="Valor de venda registrado"
            valor={v.valor_de_venda != null ? formatBRL(Number(v.valor_de_venda)) : "—"}
          />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          {descricaoPrecoSugerido()} Regra a validar com o Bruno.
        </p>
        {chamadoOrcamentoQ.data?.id && (
          <Link
            to={"/chamados/$id" as never}
            params={{ id: chamadoOrcamentoQ.data.id } as never}
            className="mt-2 inline-block text-sm font-semibold text-primary hover:underline"
          >
            Ver orçamento da Manutenção
          </Link>
        )}
      </Card>

      {custoRevisado && (
        <Card className="border-2 border-destructive p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="destructive">Custo revisado</Badge>
            <span className="text-sm font-semibold">
              A aprovação de preço anterior não vale mais.
            </span>
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <Destaque
              label={`Custo anterior${custoRevisado.versaoAnterior ? ` (v${custoRevisado.versaoAnterior})` : ""}`}
              valor={formatBRL(custoRevisado.totalAnterior)}
            />
            <Destaque
              label={`Custo novo (v${custoRevisado.versaoNova})`}
              valor={formatBRL(custoRevisado.totalNovo)}
              forte
            />
            <Destaque
              label="Diferença"
              valor={formatBRL(custoRevisado.totalNovo - custoRevisado.totalAnterior)}
            />
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            O preço foi formado sobre uma versão de orçamento agora superada. Recalcule o valor e
            submeta novamente à alçada — o acionamento de áreas fica bloqueado até a nova aprovação.
          </p>
        </Card>
      )}

      {pendente && (

        <Card className="border-2 border-[hsl(42_90%_50%)] p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="bg-[hsl(42_90%_50%)] text-black">Aprovação pendente</Badge>
            <span className="text-sm text-muted-foreground">
              Nível {pendente.nivel === "DIRETORIA" ? "Diretoria" : "Gerente Comercial"} ·{" "}
              {formatBRL(Number(pendente.valor_proposto ?? 0))} ·{" "}
              {Number(pendente.desconto_percentual ?? 0).toFixed(2)}% de desconto
            </span>
          </div>
          <p className="mt-2 text-sm">
            Justificativa enviada: <span className="text-muted-foreground">{pendente.justificativa}</span>
          </p>
          <p className="mt-2 text-sm font-semibold text-destructive">
            O fluxo fica bloqueado até a decisão do aprovador.
          </p>
        </Card>
      )}

      {!pendente && v.status_veiculo === "EM_NEGOCIACAO" && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-l-4 border-l-primary p-4">
          <div>
            <h2 className="text-base font-bold">Próximo passo</h2>
            <p className="text-sm text-muted-foreground">
              Valor de venda confirmado. Acione Documentação, Multas e Débitos e Financeiro no
              painel de execução do veículo.
            </p>
          </div>
          <Button asChild className="h-11">
            <Link to={"/veiculos/$id" as never} params={{ id } as never}>
              Acionar áreas do veículo
            </Link>
          </Button>
        </Card>
      )}



      <LogisticaEntrega veiculoId={id} clienteId={clienteId || null} />

      <Card className="p-4">
        <h2 className="mb-3 text-base font-bold">Proposta ao cliente</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <div>
              <Label htmlFor="cliente">Cliente (obrigatório)</Label>
              <Select
                value={clienteId}
                onValueChange={setClienteId}
                disabled={!!pendente || !podeComercial}
              >
                <SelectTrigger id="cliente" className="h-12">
                  <SelectValue placeholder="Selecione o cliente da venda" />
                </SelectTrigger>
                <SelectContent>
                  {(clientesQ.data ?? []).map((c: any) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome}
                      {c.documento ? ` · ${c.documento}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">
                Sem cliente não há oportunidade — contrato e nota fiscal dependem dele.{" "}
                <Link to={"/clientes/novo" as never} className="underline">
                  Cadastrar cliente
                </Link>
                .
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                Vendedor responsável:{" "}
                <span className="font-medium text-foreground">{nomeVendedor}</span>
              </p>
            </div>
            <div>
              <Label htmlFor="valor">Valor proposto ao cliente (R$)</Label>
              <Input
                id="valor"
                className="h-12 text-lg tabular-nums"
                inputMode="decimal"
                placeholder="0,00"
                value={valorStr}
                onChange={(e) => setValorStr(e.target.value.replace(/[^\d.,]/g, ""))}
                disabled={!!pendente || !podeComercial}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 self-start">
            <Metrica
              label="Margem (R$)"
              valor={temValor ? formatBRL(margem) : "—"}
              negativo={temValor && margem < 0}
            />
            <Metrica
              label="Margem (%)"
              valor={temValor ? `${margemPct.toFixed(2)}%` : "—"}
              negativo={temValor && margem < 0}
            />
            <Metrica
              label="Desconto proposto"
              valor={temValor ? `${descontoPct.toFixed(2)}%` : "—"}
              negativo={precisaAprovacao}
            />
            <Metrica label="Sua alçada" valor={`até ${limite.toFixed(2)}%`} />
          </div>
        </div>

        {precisaAprovacao && !pendente && (
          <div className="mt-4">
            <Label htmlFor="just">Justificativa (obrigatória)</Label>
            <Textarea
              id="just"
              rows={3}
              maxLength={1000}
              placeholder="Explique o motivo do desconto acima da sua alçada."
              value={justificativa}
              onChange={(e) => setJustificativa(e.target.value)}
            />
          </div>
        )}

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button
            className="h-12 w-full sm:w-auto"
            disabled={
              !podeComercial ||
              !!pendente ||
              !clienteId ||
              !temValor ||
              proporM.isPending ||
              (precisaAprovacao && justificativa.trim().length < 5)
            }
            variant={precisaAprovacao ? "secondary" : "default"}
            onClick={() => proporM.mutate()}
          >
            {proporM.isPending
              ? "Enviando…"
              : precisaAprovacao
                ? "Solicitar aprovação"
                : "Confirmar valor proposto"}
          </Button>
          {precisaAprovacao && !pendente && (
            <p className="self-center text-sm text-muted-foreground">
              Desconto acima da sua alçada — segue para{" "}
              {descontoPct <=
              Number(
                (alcadasQ.data ?? []).find((a: any) => a.nivel === "GERENTE_COMERCIAL")
                  ?.desconto_maximo_percentual ?? 12,
              )
                ? "o Gerente Comercial"
                : "a Diretoria"}
              .
            </p>
          )}
        </div>
        {!podeComercial && (
          <p className="mt-2 text-sm text-muted-foreground">
            Somente o perfil Comercial pode registrar a proposta.
          </p>
        )}
      </Card>
    </div>
  );
}

function Destaque({ label, valor, forte }: { label: string; valor: string; forte?: boolean }) {
  return (
    <div className={cn("rounded-lg border border-border p-3", forte && "border-primary bg-primary/5")}>
      <div className="text-xs font-bold uppercase text-muted-foreground">{label}</div>
      <div className="mt-1 text-lg font-bold tabular-nums">{valor}</div>
    </div>
  );
}

function Metrica({ label, valor, negativo }: { label: string; valor: string; negativo?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-lg border border-border p-3",
        negativo && "border-destructive bg-destructive/10",
      )}
    >
      <div className="text-xs font-bold uppercase text-muted-foreground">{label}</div>
      <div className={cn("mt-1 text-lg font-bold tabular-nums", negativo && "text-destructive")}>
        {valor}
      </div>
    </div>
  );
}
