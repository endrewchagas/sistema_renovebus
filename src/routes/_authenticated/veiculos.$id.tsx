import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LogisticaEntrega } from "@/components/logistica-entrega";
import { VeiculoStatusBadge } from "@/components/veiculo-status-badge";
import { TrilhasParalelas } from "@/components/trilhas-paralelas";
import { DocumentoVeiculo } from "@/components/documento-veiculo";
import { SlaBadge } from "@/components/sla-badge";
import { formatBRL, formatDate, formatDateTime, formatKM } from "@/lib/format";
import { statusVeiculoLabel } from "@/lib/veiculo-status";
import { SolicitarRevisaoOrcamentoModal } from "@/components/solicitar-revisao-orcamento-modal";
import { useProfile } from "@/hooks/use-profile";

/** Rótulos do enum motivo_revisao_orcamento. */
const MOTIVO_REVISAO_LABEL: Record<string, string> = {
  MUDANCA_ESCOPO: "Mudança de escopo",
  AVARIA_POSTERIOR: "Avaria posterior",
  RENEGOCIACAO: "Renegociação",
  DIVERGENCIA: "Divergência",
  OUTRO: "Outro",
};

export const Route = createFileRoute("/_authenticated/veiculos/$id")({
  head: () => ({
    meta: [
      { title: "Ficha do veículo — Workflow de Vendas" },
      { name: "description", content: "Dados gerais, chamados, anexos e histórico de auditoria do veículo." },
      { property: "og:title", content: "Ficha do veículo" },
      { property: "og:description", content: "Todas as informações do veículo em um só lugar." },
    ],
  }),
  component: VeiculoDetalhe,
});

function VeiculoDetalhe() {
  const { id } = Route.useParams();
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const [revisaoAberta, setRevisaoAberta] = useState(false);
  const podeSolicitarRevisao = ["comercial", "gerente_comercial", "administrador"].includes(
    profile?.perfil ?? "",
  );

  const veiculo = useQuery({
    queryKey: ["veiculo", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("veiculos_seg")
        .select(
          "id, prefixo_frota, prefixo, placa, renavam, marca, modelo, modelo_chassi, marca_carroceria, modelo_carroceria, config_eixos, capacidade, tipo, acessorios, empresa, regional, operacao, ata_validacao, ano_fabricacao, ano_modelo, quilometragem, filial, unidade, preco_ata, custo_preparacao_orcado, custo_preparacao_realizado, preco_sugerido_venda, status_veiculo, observacao_geral, created_at, updated_at, responsavel:profiles!veiculos_responsavel_profiles_fkey(nome_completo, nome)",
        )
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const chamados = useQuery({
    queryKey: ["veiculo", id, "chamados"],
    queryFn: async () => {
      const { data } = await supabase
        .from("chamados")
        .select("id, codigo, tipo, status, aberto_em, prazo_sla, concluido_em, responsavel:profiles!chamados_responsavel_profiles_fkey(nome_completo, nome)")
        .eq("veiculo_id", id)
        .order("aberto_em", { ascending: false });
      return data ?? [];
    },
  });

  const anexos = useQuery({
    queryKey: ["veiculo", id, "anexos"],
    queryFn: async () => {
      const { data } = await supabase
        .from("anexos")
        .select("id, arquivo_url, tipo, legenda, data_captura, criado_em")
        .eq("entidade_tipo", "veiculo")
        .eq("entidade_id", id)
        .order("criado_em", { ascending: false });
      return data ?? [];
    },
  });

  const historico = useQuery({
    queryKey: ["veiculo", id, "historico"],
    queryFn: async () => {
      const { data } = await supabase
        .from("historico_auditoria")
        .select("id, acao, campo_alterado, valor_anterior, valor_novo, criado_em, usuario:profiles!historico_auditoria_usuario_profiles_fkey(nome_completo, nome)")
        .eq("entidade_tipo", "veiculo")
        .eq("entidade_id", id)
        .order("criado_em", { ascending: false });
      return data ?? [];
    },
  });

  const versoesOrcamento = useQuery({
    queryKey: ["veiculo", id, "orcamento-versoes"],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("orcamentos")
        .select(
          "id,versao,situacao_versao,status,valor_total,data_orcamento,concluido_em,created_at,responsavel_id,motivo_revisao,descricao_motivo,solicitado_em,solicitado_por_id",
        )
        .eq("veiculo_id", id)
        .order("versao", { ascending: false });
      const rows = (data ?? []) as any[];
      const ids = Array.from(
        new Set(rows.flatMap((r) => [r.responsavel_id, r.solicitado_por_id]).filter(Boolean)),
      );
      let nomes = new Map<string, string>();
      if (ids.length) {
        const { data: ps } = await supabase
          .from("profiles")
          .select("id,nome_completo,nome")
          .in("id", ids as string[]);
        nomes = new Map((ps ?? []).map((p: any) => [p.id, p.nome_completo ?? p.nome ?? "—"]));
      }
      return rows.map((r) => ({
        ...r,
        autor: nomes.get(r.responsavel_id) ?? nomes.get(r.solicitado_por_id) ?? "—",
      }));
    },
  });

  const prevEntrega = useQuery({
    queryKey: ["veiculo", id, "prev-entrega"],
    queryFn: async () => {
      const { data } = await supabase
        .from("chamado_preparacao_info")
        .select("data_prevista_entrega,chamados!inner(veiculo_id)")
        .eq("chamados.veiculo_id", id)
        .maybeSingle();
      return data?.data_prevista_entrega ?? null;
    },
  });

  if (veiculo.isLoading) {
    return <div className="p-6 space-y-3"><Skeleton className="h-24" /><Skeleton className="h-64" /></div>;
  }
  const temOrcamentoVigente = (versoesOrcamento.data ?? []).some(
    (o: any) => o.situacao_versao === "VIGENTE" && o.status === "CONCLUIDO",
  );
  const v: any = veiculo.data;
  if (!v) return <div className="p-6"><Card className="p-6">Veículo não encontrado.</Card></div>;

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHeader
        title={`${v.prefixo_frota ?? v.prefixo ?? "Sem prefixo"} · ${v.placa ?? "Sem placa"}`}
        subtitle={[v.marca, v.modelo].filter(Boolean).join(" ") || "Sem modelo"}
        back
        fallbackTo="/veiculos"
      />

      <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <VeiculoStatusBadge status={v.status_veiculo} />
          <span className="text-xs text-muted-foreground">
            Última atualização: {formatDateTime(v.updated_at)}
          </span>
          {prevEntrega.data && (
            <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold">
              Prev. entrega: {formatDate(prevEntrega.data)}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm text-foreground">
          <span>
            Responsável: <strong>{v.responsavel?.nome_completo ?? v.responsavel?.nome ?? "—"}</strong>
          </span>
          {podeSolicitarRevisao && temOrcamentoVigente && (
            <Button variant="outline" size="sm" onClick={() => setRevisaoAberta(true)}>
              Solicitar atualização de orçamento
            </Button>
          )}
        </div>
      </Card>

      {podeSolicitarRevisao && (
        <SolicitarRevisaoOrcamentoModal
          open={revisaoAberta}
          onOpenChange={setRevisaoAberta}
          veiculoId={v.id}
          onDone={() => {
            qc.invalidateQueries({ queryKey: ["veiculo", id] });
          }}
        />
      )}

      <ProximaAcao veiculoId={v.id} status={v.status_veiculo} />

      {[
        "ORCAMENTO_CONCLUIDO",
        "AGUARDANDO_APROVACAO",
        "EM_NEGOCIACAO",
        "AGUARDANDO_PAGAMENTO",
        "EM_CONTRATACAO",
        "EM_PREPARACAO",
        "EM_REGULARIZACAO",
        "PRONTO_PARA_ENTREGA",
        "ENTREGA_AGENDADA",
        "ENTREGUE",
      ].includes(v.status_veiculo) && (
        <TrilhasParalelas veiculoId={v.id} statusVeiculo={v.status_veiculo} />
      )}



      <Tabs defaultValue="dados">
        <TabsList className="h-12">
          <TabsTrigger value="dados" className="h-10">Dados Gerais</TabsTrigger>
          <TabsTrigger value="chamados" className="h-10">Chamados</TabsTrigger>
          <TabsTrigger value="anexos" className="h-10">Anexos</TabsTrigger>
          <TabsTrigger value="historico" className="h-10">Histórico</TabsTrigger>
        </TabsList>

        <TabsContent value="dados" className="mt-3">
          <Card className="p-4 space-y-5">
            <Bloco titulo="Identificação">
              <Field label="Prefixo/Frota" value={v.prefixo_frota ?? v.prefixo} />
              <Field label="Placa" value={v.placa} />
              <Field label="Renavam" value={v.renavam} />

              <Field label="Ano fabricação" value={v.ano_fabricacao} />
              <Field label="Ano modelo" value={v.ano_modelo} />
            </Bloco>

            <Bloco titulo="Ficha técnica">
              <Field label="Marca do chassi" value={v.marca} />
              <Field label="Modelo do chassi" value={v.modelo_chassi ?? v.modelo} />
              <Field label="Marca da carroceria" value={v.marca_carroceria} />
              <Field label="Modelo da carroceria" value={v.modelo_carroceria} />
              <Field label="Configuração de eixos" value={v.config_eixos} />
              <Field label="Capacidade" value={v.capacidade} />
              <Field label="Tipo" value={v.tipo} />
              <Field label="Quilometragem" value={v.quilometragem != null ? formatKM(v.quilometragem) : null} />
              <Field label="Acessórios" value={v.acessorios} />
            </Bloco>

            <Bloco titulo="Operação e valores">
              <Field label="Empresa" value={v.empresa} />
              <Field label="Regional" value={v.regional} />
              <Field label="Filial" value={v.filial} />
              <Field label="Unidade" value={v.unidade} />
              <Field label="Operação" value={v.operacao} />
              <Field label="Ata de validação" value={v.ata_validacao} />
              <Field label="Preço de ata" value={v.preco_ata != null ? formatBRL(v.preco_ata) : null} />
              <Field label="Custo preparação (orçado)" value={v.custo_preparacao_orcado != null ? formatBRL(v.custo_preparacao_orcado) : null} />
              <Field label="Custo preparação (realizado)" value={v.custo_preparacao_realizado != null ? formatBRL(v.custo_preparacao_realizado) : null} />
              <Field label="Preço sugerido de venda" value={v.preco_sugerido_venda != null ? formatBRL(v.preco_sugerido_venda) : null} />
              <Field label="Status" value={statusVeiculoLabel(v.status_veiculo)} />
            </Bloco>

            {v.observacao_geral && (
              <div>
                <div className="text-xs uppercase tracking-wide text-muted-foreground">Observação geral</div>
                <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{v.observacao_geral}</p>
              </div>
            )}
          </Card>

          <div className="mt-4">
            <LogisticaEntrega veiculoId={id} exigirCliente />
          </div>
        </TabsContent>

        <TabsContent value="chamados" className="mt-3">
          <Card className="p-0 overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Código</th>
                  <th className="px-3 py-2">Tipo</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Responsável</th>
                  <th className="px-3 py-2">Aberto em</th>
                  <th className="px-3 py-2">Prazo</th>
                </tr>
              </thead>
              <tbody>
                {chamados.isLoading && (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">Carregando…</td></tr>
                )}
                {!chamados.isLoading && (chamados.data?.length ?? 0) === 0 && (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">Nenhum chamado vinculado.</td></tr>
                )}
                {(chamados.data ?? []).map((c: any) => (
                  <tr key={c.id} className="border-t border-border">
                    <td className="px-3 py-2 font-semibold">{c.codigo}</td>
                    <td className="px-3 py-2">{c.tipo}</td>
                    <td className="px-3 py-2">{c.status}</td>
                    <td className="px-3 py-2">{c.responsavel?.nome_completo ?? c.responsavel?.nome ?? "—"}</td>
                    <td className="px-3 py-2 tabular-nums">{formatDateTime(c.aberto_em)}</td>
                    <td className="px-3 py-2 tabular-nums">
                      <div>{c.prazo_sla ? formatDateTime(c.prazo_sla) : "—"}</div>
                      <SlaBadge className="mt-1" prazo={c.prazo_sla} status={c.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <Card className="mt-3 p-4">
            <h2 className="text-base font-bold">Versões do orçamento</h2>
            <p className="text-sm text-muted-foreground">
              A versão vigente é a que alimenta os custos do veículo. As anteriores ficam em modo
              leitura.
            </p>
            {versoesOrcamento.isLoading ? (
              <p className="mt-3 text-sm text-muted-foreground">Carregando…</p>
            ) : (versoesOrcamento.data?.length ?? 0) === 0 ? (
              <p className="mt-3 text-sm text-muted-foreground">Nenhum orçamento para este veículo.</p>
            ) : (
              <ul className="mt-3 divide-y divide-border">
                {(versoesOrcamento.data ?? []).map((o: any) => (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        v{o.versao}{" "}
                        <span
                          className={
                            o.situacao_versao === "VIGENTE"
                              ? "rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary"
                              : "rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground"
                          }
                        >
                          {o.situacao_versao === "VIGENTE" ? "Vigente" : "Superada"}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(o.concluido_em ?? o.data_orcamento ?? o.created_at)} · {o.autor}
                        {o.motivo_revisao
                          ? ` · Motivo: ${MOTIVO_REVISAO_LABEL[o.motivo_revisao] ?? o.motivo_revisao}`
                          : ""}
                      </p>
                      {o.descricao_motivo && (
                        <p className="text-xs text-muted-foreground">{o.descricao_motivo}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-semibold tabular-nums">
                        {formatBRL(o.valor_total)}
                      </span>
                      <Button asChild variant="outline" size="sm">
                        <Link to="/orcamentos/$id" params={{ id: o.id }}>
                          {o.situacao_versao === "VIGENTE" ? "Abrir" : "Ver (leitura)"}
                        </Link>
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </TabsContent>


        <TabsContent value="anexos" className="mt-3 space-y-3">
          <DocumentoVeiculo veiculoId={id} />
          <Card className="p-4">
            {anexos.isLoading && <p className="text-muted-foreground">Carregando…</p>}
            {!anexos.isLoading && (anexos.data?.length ?? 0) === 0 && (
              <p className="text-muted-foreground">Nenhum anexo enviado.</p>
            )}
            <ul className="divide-y divide-border">
              {(anexos.data ?? []).map((a: any) => (
                <li key={a.id} className="flex items-center justify-between py-2 text-sm">
                  <div>
                    <a href={a.arquivo_url} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
                      {a.legenda || a.arquivo_url.split("/").pop()}
                    </a>
                    <div className="text-xs text-muted-foreground">{a.tipo} · {formatDateTime(a.criado_em)}</div>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </TabsContent>

        <TabsContent value="historico" className="mt-3">
          <Card className="p-4">
            {historico.isLoading && <p className="text-muted-foreground">Carregando…</p>}
            {!historico.isLoading && (historico.data?.length ?? 0) === 0 && (
              <p className="text-muted-foreground">Sem registros de auditoria.</p>
            )}
            <ol className="relative ml-3 border-l border-border">
              {(historico.data ?? []).map((h: any) => (
                <li key={h.id} className="mb-4 ml-4">
                  <span className="absolute -left-[7px] mt-1 h-3 w-3 rounded-full bg-primary" />
                  <div className="text-xs text-muted-foreground tabular-nums">{formatDateTime(h.criado_em)}</div>
                  <div className="text-sm text-foreground">
                    <strong>{h.usuario?.nome_completo ?? h.usuario?.nome ?? "Sistema"}</strong>
                    {" — "}{h.acao}
                    {h.campo_alterado && (
                      <> · <span className="text-muted-foreground">{h.campo_alterado}</span></>
                    )}
                  </div>
                  {(h.valor_anterior || h.valor_novo) && (
                    <div className="mt-1 text-xs text-muted-foreground">
                      {h.valor_anterior ? <>De: <code>{h.valor_anterior}</code> </> : null}
                      {h.valor_novo ? <>→ Para: <code>{h.valor_novo}</code></> : null}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </Card>
        </TabsContent>
      </Tabs>

      <div className="text-xs text-muted-foreground">
        <Link to="/veiculos" className="text-primary hover:underline">Voltar à lista</Link>
      </div>
    </div>
  );
}

/** Faixa que diz ao Comercial qual é o próximo passo do fluxo neste veículo. */
function ProximaAcao({ veiculoId, status }: { veiculoId: string; status: string }) {
  const mapa: Record<string, { texto: string; link?: { rotulo: string; to: string } }> = {
    DISPONIVEL: { texto: "Próximo passo: solicitar o orçamento à Manutenção pelo painel comercial." },
    EM_ORCAMENTO: { texto: "Próximo passo: aguardar a Manutenção devolver o orçamento." },
    ORCAMENTO_CONCLUIDO: {
      texto: "Próximo passo: analisar o preço e propor o valor de venda.",
      link: { rotulo: "Analisar preço", to: "/analise-preco/$id" },
    },
    AGUARDANDO_APROVACAO: { texto: "Próximo passo: aguardar a decisão da aprovação de desconto." },
    EM_NEGOCIACAO: {
      texto:
        "Próximo passo: acionar Documentação, Multas e Débitos e Financeiro no painel de execução abaixo.",
    },
    AGUARDANDO_PAGAMENTO: { texto: "Próximo passo: o Financeiro precisa confirmar sinal e quitação." },
    EM_CONTRATACAO: { texto: "Próximo passo: concluir o contrato e anexar as assinaturas." },
    EM_PREPARACAO: { texto: "Próximo passo: acompanhar a preparação com a Manutenção." },
    EM_REGULARIZACAO: { texto: "Próximo passo: concluir documentação, multas e débitos." },
    PRONTO_PARA_ENTREGA: { texto: "Próximo passo: emitir a nota fiscal e agendar a entrega." },
    ENTREGA_AGENDADA: { texto: "Próximo passo: confirmar a entrega do veículo." },
    ENTREGUE: { texto: "Próximo passo: acompanhar a transferência de propriedade (30 dias)." },
  };
  const item = mapa[status];
  if (!item) return null;
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 border-l-4 border-l-primary p-4">
      <p className="text-sm font-medium text-foreground">{item.texto}</p>
      {item.link && (
        <Button asChild className="h-11">
          <Link to={item.link.to as never} params={{ id: veiculoId } as never}>
            {item.link.rotulo}
          </Link>
        </Button>
      )}
    </Card>
  );
}

/** Agrupa campos da ficha em um bloco com título. */
function Bloco({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold text-foreground">{titulo}</h3>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">{children}</dl>
    </section>
  );
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium text-foreground">{value ?? "—"}</dd>
    </div>
  );
}
