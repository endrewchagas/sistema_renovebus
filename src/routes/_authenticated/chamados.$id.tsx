import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ChamadoComentarios } from "@/components/chamado-comentarios";
import { ChamadoDocumentacaoForm } from "@/components/chamado-documentacao-form";
import { ChamadoMultasForm } from "@/components/chamado-multas-form";
import { ChamadoFinanceiroForm } from "@/components/chamado-financeiro-form";
import { ChamadoPreparacaoForm } from "@/components/chamado-preparacao-form";
import { ChamadoEmbarcadosForm } from "@/components/chamado-embarcados-form";
import { ChamadoContratoForm } from "@/components/chamado-contrato-form";
import { ChamadoTransferenciaForm } from "@/components/chamado-transferencia-form";
import { ChamadoNfForm } from "@/components/chamado-nf-form";
import { ChamadoEntregaForm } from "@/components/chamado-entrega-form";

import { SlaBadge } from "@/components/sla-badge";
import { formatBRL, formatDate } from "@/lib/format";
import { baixarPdfOrcamento } from "@/lib/orcamento-baixar-pdf";
import { signFotos } from "@/lib/storage-fotos";
import { AnexoVisualizador } from "@/components/anexo-visualizador";
import { ORIGEM_ANEXO_LABEL } from "@/lib/comprovantes";
import { listarDocumentosVeiculo } from "@/lib/documento-veiculo";
import { useProfile } from "@/hooks/use-profile";
import { LogisticaEntrega } from "@/components/logistica-entrega";


export const Route = createFileRoute("/_authenticated/chamados/$id")({
  head: ({ params }) => ({
    meta: [
      { title: `Chamado ${params.id.slice(0, 8)} — Workflow de Vendas` },
      { name: "description", content: "Detalhes, anexos e comentários do chamado." },
      { property: "og:title", content: "Chamado" },
      { property: "og:description", content: "Chamado interno com comentários em ordem cronológica." },
    ],
  }),
  component: ChamadoDetail,
});

function fmt(d: string | null) {
  if (!d) return "—";
  return new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function ChamadoDetail() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const router = useRouter();
  const { data: profile } = useProfile();
  const [abrindo, setAbrindo] = useState(false);
  const [baixando, setBaixando] = useState(false);
  const podeOrcar = profile?.perfil === "manutencao" || profile?.perfil === "administrador";

  const q = useQuery({
    queryKey: ["chamado", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chamados")
        .select(
          "id,codigo,tipo,status,aberto_em,prazo_sla,concluido_em,observacoes,veiculo_id,veiculo:veiculos!chamados_veiculo_id_fkey(id,prefixo_frota,prefixo,placa,modelo),solicitante:profiles!chamados_solicitante_profiles_fkey(nome,nome_completo),responsavel:profiles!chamados_responsavel_profiles_fkey(nome,nome_completo)",
        )
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const orcamentoQ = useQuery({
    queryKey: ["chamado", id, "orcamento"],
    queryFn: async () => {
      const { data } = await supabase
        .from("orcamentos")
        .select(
          "id,status,parecer_tecnico,concluido_em,data_orcamento,responsavel_id,valor_total,subtotal_custo_comercial,subtotal_custo_manutencao",
        )
        .eq("chamado_id", id)
        .maybeSingle();
      if (!data) return null;
      let responsavel: string | null = null;
      if ((data as any).responsavel_id) {
        const { data: p } = await supabase
          .from("profiles")
          .select("nome,nome_completo")
          .eq("id", (data as any).responsavel_id)
          .maybeSingle();
        responsavel = (p as any)?.nome_completo || (p as any)?.nome || null;
      }
      return { ...(data as any), responsavel };
    },
  });

  const orcamentoId = (orcamentoQ.data as any)?.id as string | undefined;
  const orcamentoConcluido = (orcamentoQ.data as any)?.status === "CONCLUIDO";

  const orcItensQ = useQuery({
    queryKey: ["chamado", id, "orcamento-itens", orcamentoId],
    enabled: !!orcamentoId && orcamentoConcluido,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orcamento_itens")
        .select("id,tipo_servico,classificacao_custo,valor,observacao,created_at")
        .eq("orcamento_id", orcamentoId as string)
        .order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });

  async function baixarPdf() {
    if (!orcamentoId) return;
    setBaixando(true);
    try {
      await baixarPdfOrcamento(orcamentoId);
    } catch (e: any) {
      toast.error(e?.message ?? "Falha ao gerar o PDF.");
    } finally {
      setBaixando(false);
    }
  }

  const anexos = useQuery({
    queryKey: ["chamado", id, "anexos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("anexos")
        .select("id,arquivo_url,legenda,data_captura,criado_em,origem,nome_arquivo,bucket")
        .eq("entidade_tipo", "chamado")
        .eq("entidade_id", id)
        .order("criado_em", { ascending: true });
      if (error) throw error;
      const rows = data ?? [];
      const signed = await signFotos(rows.map((r: any) => ({ url: r.arquivo_url, bucket: r.bucket })));
      return rows.map((r: any) => ({ ...r, url: signed[r.arquivo_url] ?? r.arquivo_url }));
    },
  });

  const veiculoId = (q.data as any)?.veiculo_id as string | undefined;

  const docsVeiculo = useQuery({
    queryKey: ["chamado", id, "documentos-veiculo"],
    enabled: !!veiculoId,
    queryFn: async () => {
      const rows = await listarDocumentosVeiculo(veiculoId as string);
      const signed = await signFotos(rows.map((r: any) => ({ url: r.arquivo_url, bucket: r.bucket })));
      return rows.map((r: any) => ({ ...r, url: signed[r.arquivo_url] ?? r.arquivo_url }));
    },
  });



  async function abrirOrcamento() {
    setAbrindo(true);
    const { data, error } = await supabase.rpc("abrir_orcamento" as any, { p_chamado: id });
    setAbrindo(false);
    if (error) return toast.error(error.message);
    navigate({ to: "/orcamentos/$id" as never, params: { id: data as string } as never });
  }


  if (q.isLoading) {
    return (
      <div className="space-y-4">
        <PageHeader title="Chamado" back />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (q.isError) {
    const message = q.error instanceof Error ? q.error.message : "Não foi possível carregar o chamado.";
    return (
      <div className="space-y-4">
        <PageHeader title="Erro ao carregar chamado" back />
        <Card className="space-y-4 p-4">
          <p className="text-sm text-destructive">{message}</p>
          <Button
            onClick={() => {
              router.invalidate();
              void q.refetch();
            }}
          >
            Tentar novamente
          </Button>
        </Card>
      </div>
    );
  }
  const c = q.data;
  if (!c) {
    return (
      <div>
        <PageHeader title="Chamado não encontrado" back />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Chamado ${c.codigo}`}
        subtitle={`${c.tipo} · ${String(c.status).replaceAll("_", " ")}`}
        back
      />

      {c.tipo === "ORCAMENTO" && orcamentoConcluido && (
        <Card className="p-4">
          <h3 className="mb-3 text-base font-bold">Orçamento devolvido pela Manutenção</h3>
          {(orcItensQ.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum serviço lançado.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="py-2 pr-3 font-bold">Serviço</th>
                    <th className="py-2 pr-3 font-bold">Classificação</th>
                    <th className="py-2 text-right font-bold">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {(orcItensQ.data ?? []).map((i: any) => (
                    <tr key={i.id} className="border-b border-border/60">
                      <td className="py-1.5 pr-3">
                        <span className="font-medium">{i.tipo_servico}</span>
                        {i.observacao && (
                          <span className="block text-xs text-muted-foreground">{i.observacao}</span>
                        )}
                      </td>
                      <td className="py-1.5 pr-3 text-muted-foreground">
                        {i.classificacao_custo === "CUSTO_COMERCIAL" ? "Comercial" : "Manutenção"}
                      </td>
                      <td className="py-1.5 text-right tabular-nums">{formatBRL(i.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Total rotulo="Subtotal comercial" valor={(orcamentoQ.data as any)?.subtotal_custo_comercial} />
            <Total rotulo="Subtotal manutenção" valor={(orcamentoQ.data as any)?.subtotal_custo_manutencao} />
            <Total rotulo="Total geral" valor={(orcamentoQ.data as any)?.valor_total} destaque />
          </div>

          <p className="mt-3 text-xs text-muted-foreground">
            Precificado por {(orcamentoQ.data as any)?.responsavel ?? "—"} em{" "}
            {formatDate(
              (orcamentoQ.data as any)?.concluido_em ?? (orcamentoQ.data as any)?.data_orcamento,
            )}
          </p>

          {(orcamentoQ.data as any)?.parecer_tecnico && (
            <div className="mt-3">
              <div className="text-xs font-bold uppercase text-muted-foreground">Parecer técnico</div>
              <p className="mt-1 whitespace-pre-wrap text-sm">
                {(orcamentoQ.data as any).parecer_tecnico}
              </p>
            </div>
          )}
        </Card>
      )}

      {c.tipo === "ORCAMENTO" && (
        <Card className="p-4">
          <h3 className="mb-3 text-base font-bold">
            Fotos enviadas pelo Comercial ({anexos.data?.length ?? 0})
          </h3>
          {(anexos.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhuma foto anexada pelo Comercial.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {(anexos.data ?? []).map((a: any) => (
                <li key={a.id} className="rounded-lg border border-border p-2">
                  <a href={a.url} target="_blank" rel="noreferrer">
                    <img src={a.url} alt={a.legenda ?? ""} className="h-40 w-full rounded object-cover" />
                  </a>
                  <div className="mt-2 space-y-0.5 text-xs">
                    {a.legenda && <div className="font-semibold text-foreground">{a.legenda}</div>}
                    <div className="text-muted-foreground">Captura: {formatDate(a.data_captura)}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {podeOrcar && !orcamentoConcluido && c.status !== "CANCELADO" && (
              <Button
                className="h-12 w-full sm:w-auto"
                disabled={abrindo}
                onClick={() =>
                  orcamentoId
                    ? navigate({
                        to: "/orcamentos/$id" as never,
                        params: { id: orcamentoId } as never,
                      })
                    : abrirOrcamento()
                }
              >
                {abrindo ? "Abrindo…" : "Orçamento"}
              </Button>
            )}
            {orcamentoId && (
              <>
                <Button
                  variant="outline"
                  className="h-12 w-full sm:w-auto"
                  disabled={baixando}
                  onClick={baixarPdf}
                >
                  {baixando ? "Gerando…" : "Baixar PDF"}
                </Button>
                <Button
                  variant="outline"
                  className="h-12 w-full sm:w-auto"
                  onClick={() =>
                    navigate({
                      to: "/orcamentos/$id" as never,
                      params: { id: orcamentoId } as never,
                    })
                  }
                >
                  Ver orçamento
                </Button>
              </>
            )}
          </div>
        </Card>
      )}

      <Card className="p-4">

        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <Info label="Veículo">
            {c.veiculo ? (
              <Link
                to={"/veiculos/$id" as never}
                params={{ id: c.veiculo.id } as never}
                className="font-semibold text-primary hover:underline"
              >
                {c.veiculo.prefixo_frota || c.veiculo.prefixo || "—"} · {c.veiculo.placa || "s/placa"} · {c.veiculo.modelo || "—"}
              </Link>
            ) : (
              "—"
            )}
          </Info>
          <Info label="Solicitante">
            {(c as any).solicitante?.nome_completo || (c as any).solicitante?.nome || "—"}
          </Info>
          <Info label="Responsável">
            {(c as any).responsavel?.nome_completo || (c as any).responsavel?.nome || "—"}
          </Info>
          <Info label="Aberto em">{fmt(c.aberto_em)}</Info>
          <Info label="Prazo SLA">
            <span className="block">{fmt(c.prazo_sla)}</span>
            <SlaBadge className="mt-1" prazo={c.prazo_sla} status={c.status} />
          </Info>
          <Info label="Concluído em">{fmt(c.concluido_em)}</Info>
          {c.observacoes && (
            <div className="sm:col-span-2">
              <div className="text-xs font-bold uppercase text-muted-foreground">Observações</div>
              <p className="mt-1 whitespace-pre-wrap text-sm">{c.observacoes}</p>
            </div>
          )}
        </div>
      </Card>

      {c.veiculo_id && (
        <Card className="p-4">
          <h3 className="text-base font-bold">
            Documentos do veículo ({docsVeiculo.data?.length ?? 0})
          </h3>
          <p className="mb-3 mt-0.5 text-xs text-muted-foreground">
            Anexados pelo Comercial. Valem para todas as áreas deste veículo. Bloco somente leitura.
          </p>
          {(docsVeiculo.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum documento do veículo anexado.</p>
          ) : (
            <ul className="flex flex-wrap gap-3">
              {(docsVeiculo.data ?? []).map((d: any) => (
                <li key={d.id} className="space-y-1">
                  <AnexoVisualizador caminho={d.arquivo_url} nome={d.nome_arquivo ?? d.legenda} />
                  <div className="text-xs text-muted-foreground">
                    Enviado em {formatDate(d.criado_em)}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {c.tipo !== "ORCAMENTO" && (
        <Card className="p-4">
          <h3 className="mb-3 text-base font-bold">Anexos ({anexos.data?.length ?? 0})</h3>
          {(anexos.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nenhum anexo enviado por esta área. Os documentos do veículo aparecem no bloco acima.
            </p>
          ) : (
            <div className="space-y-4">
              {Object.entries(
                (anexos.data ?? []).reduce((acc: Record<string, any[]>, a: any) => {
                  const k = a.origem ?? "OUTROS";
                  (acc[k] ??= []).push(a);
                  return acc;
                }, {}),
              ).map(([origem, lista]) => (
                <div key={origem}>
                  <div className="mb-2 text-xs font-bold uppercase text-muted-foreground">
                    {ORIGEM_ANEXO_LABEL[origem] ?? origem} ({(lista as any[]).length})
                  </div>
                  <ul className="flex flex-wrap gap-3">
                    {(lista as any[]).map((a: any) => (
                      <li key={a.id}>
                        <AnexoVisualizador caminho={a.arquivo_url} nome={a.nome_arquivo ?? a.legenda} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}



      {c.tipo === "DOCUMENTACAO" && (
        <ChamadoDocumentacaoForm chamadoId={id} concluido={c.status === "CONCLUIDO"} />
      )}
      {c.tipo === "MULTAS_DEBITOS" && (
        <ChamadoMultasForm chamadoId={id} concluido={c.status === "CONCLUIDO"} />
      )}
      {c.tipo === "FINANCEIRO" && (
        <ChamadoFinanceiroForm chamadoId={id} concluido={c.status === "CONCLUIDO"} />
      )}
      {c.tipo === "PREPARACAO" && (
        <ChamadoPreparacaoForm chamadoId={id} concluido={c.status === "CONCLUIDO"} />
      )}
      {c.tipo === "RETIRADA_EMBARCADOS" && (
        <ChamadoEmbarcadosForm chamadoId={id} concluido={c.status === "CONCLUIDO"} />
      )}
      {c.tipo === "CONTRATO" && (
        <ChamadoContratoForm chamadoId={id} concluido={c.status === "CONCLUIDO"} />
      )}
      {(c.tipo === "NOTA_FISCAL" || c.tipo === "ENTREGA") && c.veiculo_id && (
        <LogisticaEntrega veiculoId={c.veiculo_id} />
      )}
      {c.tipo === "NOTA_FISCAL" && <ChamadoNfForm chamadoId={id} concluido={c.status === "CONCLUIDO"} />}
      {c.tipo === "ENTREGA" && <ChamadoEntregaForm chamadoId={id} concluido={c.status === "CONCLUIDO"} />}

      {c.tipo === "ENTREGA_POSVENDA" && (
        <ChamadoTransferenciaForm chamadoId={id} concluido={c.status === "CONCLUIDO"} />
      )}

      <Card className="p-4">
        <ChamadoComentarios chamadoId={id} />
      </Card>

    </div>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-xs font-bold uppercase text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-sm">{children}</div>
    </div>
  );
}

function Total({
  rotulo,
  valor,
  destaque,
}: {
  rotulo: string;
  valor: number | string | null | undefined;
  destaque?: boolean;
}) {
  return (
    <div className={`rounded-lg border p-3 ${destaque ? "border-primary bg-primary/5" : "border-border"}`}>
      <div className="text-xs font-bold uppercase text-muted-foreground">{rotulo}</div>
      <div className={`mt-0.5 tabular-nums ${destaque ? "text-lg font-bold" : "text-base font-semibold"}`}>
        {formatBRL(valor)}
      </div>
    </div>
  );
}
