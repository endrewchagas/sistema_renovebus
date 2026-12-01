import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { AlertCircle, Download, FileText, Paperclip, Upload } from "lucide-react";
import { useProfile } from "@/hooks/use-profile";
import { podeEditar } from "@/lib/perfis";
import { formatBRL, formatDate } from "@/lib/format";
import { ITEM_STATUS_LABEL } from "@/lib/trilhas";
import { uploadComprovante } from "@/lib/comprovantes";
import { AnexoVisualizador } from "@/components/anexo-visualizador";
import { EntradaArquivo } from "@/components/entrada-arquivo";
import { comprimirImagem } from "@/lib/comprimir-imagem";
import { gerarPdfMinutaContrato } from "@/lib/contrato-pdf";
import { auditarGeracaoPdf } from "@/lib/auditar-pdf";
import { invalidarProcesso } from "@/lib/invalidar";
import { useNomeVendedor } from "@/hooks/use-vendedor-nome";

const STATUSES = ["PENDENTE", "EM_ANDAMENTO", "CONCLUIDO"] as const;

interface DocItem {
  id: string;
  documento: string;
  aplicavel_a: string;
  status: string;
  arquivo_url: string | null;
  observacao: string | null;
  ordem: number;
}

export function ChamadoContratoForm({ chamadoId, concluido }: { chamadoId: string; concluido: boolean }) {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const editavel = podeEditar(profile?.perfil, "comercial") && !concluido;
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [comentario, setComentario] = useState("");

  const base = useQuery({
    queryKey: ["chamado", chamadoId, "contrato"],
    queryFn: async () => {
      const { data: ch } = await supabase
        .from("chamados")
        .select("id,codigo,oportunidade_id,veiculo_id")
        .eq("id", chamadoId)
        .maybeSingle();

      const { data: info } = await supabase
        .from("chamado_contrato_info")
        .select("*")
        .eq("chamado_id", chamadoId)
        .maybeSingle();

      const oportunidadeId = (info as any)?.oportunidade_id ?? ch?.oportunidade_id ?? null;

      let oportunidade: any = null;
      if (oportunidadeId) {
        const { data } = await supabase
          .from("oportunidades")
          .select("id,codigo,cliente_nome,cliente_documento,tipo_cliente,valor_total_proposto,status_oportunidade,responsavel_comercial_id")
          .eq("id", oportunidadeId)
          .maybeSingle();
        oportunidade = data;
      }

      let veiculos: any[] = [];
      if (oportunidadeId) {
        const { data: ov } = await supabase
          .from("oportunidade_veiculos")
          .select("veiculo_id,valor_individual")
          .eq("oportunidade_id", oportunidadeId);
        const ids = (ov ?? []).map((r: any) => r.veiculo_id);
        if (ids.length) {
          const [{ data: vs }, { data: laudos }, { data: preps }] = await Promise.all([
            supabase
              .from("veiculos_seg")
              .select("id,prefixo,prefixo_frota,placa,renavam,ano_modelo,valor_de_venda")
              .in("id", ids),
            supabase.from("chamados").select("codigo,veiculo_id").eq("tipo", "ORCAMENTO").in("veiculo_id", ids),
            supabase
              .from("chamado_preparacao_info")
              .select("data_prevista_entrega,chamados!inner(veiculo_id)")
              .in("chamados.veiculo_id", ids),
          ]);
          const laudoPor: Record<string, string> = {};
          (laudos ?? []).forEach((l: any) => {
            if (l.veiculo_id) laudoPor[l.veiculo_id] = l.codigo;
          });
          const prevPor: Record<string, string> = {};
          (preps ?? []).forEach((p: any) => {
            const vid = p.chamados?.veiculo_id;
            if (vid && p.data_prevista_entrega) prevPor[vid] = p.data_prevista_entrega;
          });
          veiculos = (ov ?? []).map((r: any) => {
            const v: any = (vs ?? []).find((x: any) => x.id === r.veiculo_id) ?? {};
            return {
              ...v,
              valor_individual: Number(r.valor_individual ?? v.valor_de_venda ?? 0),
              laudo: laudoPor[r.veiculo_id] ?? null,
              data_prevista_entrega: prevPor[r.veiculo_id] ?? null,
            };
          });
        }
      }

      return { chamado: ch, info: info as any, oportunidade, veiculos };
    },
  });

  const docs = useQuery({
    queryKey: ["chamado", chamadoId, "contrato-docs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("contrato_docs_itens")
        .select("id,documento,aplicavel_a,status,arquivo_url,observacao,ordem")
        .eq("chamado_id", chamadoId)
        .order("ordem", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as DocItem[];
    },
  });

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["chamado", chamadoId] }), invalidarProcesso(qc)]);

  const info = base.data?.info ?? null;
  const op = base.data?.oportunidade ?? null;
  const nomeVendedor = useNomeVendedor((op as any)?.responsavel_comercial_id);
  const veiculos = base.data?.veiculos ?? [];
  const itens = docs.data ?? [];

  const totalAnexo = veiculos.reduce((s: number, v: any) => s + Number(v.valor_individual ?? 0), 0);
  const maiorPrevista = veiculos
    .map((v: any) => v.data_prevista_entrega)
    .filter(Boolean)
    .sort()
    .pop() as string | undefined;

  const docsPendentes = itens.filter((i) => i.aplicavel_a !== "NAO_APLICAVEL" && i.status !== "CONCLUIDO");
  const faltaAssinaturaVendedora = !info?.assinatura_vendedora_em;
  const faltaAssinaturaCompradora = !info?.assinatura_compradora_em;
  const faltaPdf = !info?.contrato_assinado_url;
  const bloqueios: string[] = [];
  if (docsPendentes.length) bloqueios.push(`${docsPendentes.length} documento(s) do cliente pendente(s)`);
  if (faltaAssinaturaVendedora) bloqueios.push("assinatura da vendedora");
  if (faltaAssinaturaCompradora) bloqueios.push("assinatura da compradora");
  if (faltaPdf) bloqueios.push("PDF do contrato assinado");
  const podeConcluir = bloqueios.length === 0;

  async function patchInfo(values: Record<string, unknown>) {
    const { error } = await supabase
      .from("chamado_contrato_info")
      .update(values as never)
      .eq("chamado_id", chamadoId);
    if (error) return toast.error(error.message);
    refresh();
  }

  async function patchDoc(id: string, values: Record<string, unknown>) {
    const { error } = await supabase.from("contrato_docs_itens").update(values as never).eq("id", id);
    if (error) return toast.error(error.message);
    refresh();
  }

  async function enviarArquivoDoc(item: DocItem, bruto: File) {
    if (!profile) return;
    setBusy(true);
    try {
      const file = await comprimirImagem(bruto);
      const path = await uploadComprovante(file, profile.id, chamadoId, "DOCUMENTO_CLIENTE");
      await patchDoc(item.id, { arquivo_url: path, status: "CONCLUIDO" });
      toast.success("Documento anexado.");
    } catch (e: any) {
      toast.error(e.message ?? "Falha no upload.");
    } finally {
      setBusy(false);
    }
  }

  async function enviarContratoAssinado(file: File) {
    if (!profile) return;
    setBusy(true);
    try {
      const path = await uploadComprovante(file, profile.id, chamadoId, "CONTRATO_ASSINADO");
      await patchInfo({ contrato_assinado_url: path });
      toast.success("Contrato assinado anexado.");
    } catch (e: any) {
      toast.error(e.message ?? "Falha no upload.");
    } finally {
      setBusy(false);
    }
  }

  async function baixarMinuta() {
    const blob = gerarPdfMinutaContrato({
      numero: base.data?.chamado?.codigo ?? null,
      oportunidade: op?.codigo ?? null,
      vendedora: nomeVendedor.data ?? null,
      compradora: op?.cliente_nome ?? null,
      documento: op?.cliente_documento ?? null,
      tipo_cliente: op?.tipo_cliente ?? null,
      quantidade_veiculos: info?.quantidade_veiculos ?? veiculos.length,
      valor_total: Number(info?.valor_total ?? totalAnexo),
      forma_pagamento: info?.forma_pagamento ?? null,
      prazo_entrega: info?.prazo_entrega ?? null,
      foro: info?.foro ?? null,
      observacoes: info?.observacoes ?? null,
      veiculos: veiculos.map((v: any) => ({
        prefixo: v.prefixo_frota || v.prefixo,
        placa: v.placa,
        renavam: v.renavam,
        ano: v.ano_modelo,
        valor_individual: Number(v.valor_individual ?? 0),
        laudo: v.laudo,
      })),
    });
    await auditarGeracaoPdf("contrato", chamadoId);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `minuta-contrato-${op?.codigo ?? base.data?.chamado?.codigo ?? "contrato"}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function concluir() {
    setBusy(true);
    const { error } = await supabase.rpc("concluir_chamado_area" as any, {
      p_chamado: chamadoId,
      p_comentario: comentario || null,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Contrato concluído. Veículos da oportunidade em contratação.");
    invalidarProcesso(qc);
  }

  if (!info) {
    return (
      <Card className="p-4">
        <p className="text-sm text-muted-foreground">Dados do contrato não encontrados para este chamado.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {!concluido && bloqueios.length > 0 && (
        <Card className="border-status-aguardando bg-status-aguardando/15 p-4">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-5 w-5 text-status-aguardando" aria-hidden />
            <div>
              <p className="text-sm font-bold">Contrato bloqueado: {bloqueios.join(", ")}.</p>
              <p className="text-xs text-muted-foreground">
                O bloqueio alcança todos os {veiculos.length} veículo(s) da oportunidade — nenhum avança para nota
                fiscal enquanto o contrato não estiver assinado pelas duas partes.
              </p>
            </div>
          </div>
        </Card>
      )}

      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold">Quadro resumo</h3>
          <Button variant="outline" className="h-11" onClick={baixarMinuta}>
            <Download className="mr-2 h-4 w-4" /> Gerar minuta em PDF
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Leitura label="Compradora" valor={op?.cliente_nome ?? "—"} />
          <Leitura
            label="Tipo de cliente"
            valor={op?.tipo_cliente === "PJ" ? "Pessoa jurídica" : op?.tipo_cliente === "PF" ? "Pessoa física" : "—"}
          />
          <Leitura label="Quantidade de veículos" valor={String(info.quantidade_veiculos ?? veiculos.length)} />
          <Leitura label="Valor total" valor={formatBRL(Number(info.valor_total ?? totalAnexo))} />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor={`${uid}-forma-pagamento`} className="text-xs">Forma de pagamento</Label>
            <Input
              id={`${uid}-forma-pagamento`}
              className="h-11"
              defaultValue={info.forma_pagamento ?? ""}
              disabled={!editavel}
              onBlur={(e) =>
                e.target.value !== (info.forma_pagamento ?? "") &&
                patchInfo({ forma_pagamento: e.target.value || null })
              }
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-prazo-entrega`} className="text-xs">Prazo de entrega</Label>
            <Input
              id={`${uid}-prazo-entrega`}
              className="h-11"
              type="date"
              defaultValue={info.prazo_entrega ?? maiorPrevista ?? ""}
              disabled={!editavel}
              onBlur={(e) => e.target.value !== (info.prazo_entrega ?? "") && patchInfo({ prazo_entrega: e.target.value || null })}
            />
            {maiorPrevista && (
              <p className="mt-1 text-xs text-muted-foreground">
                Sugestão: {formatDate(maiorPrevista)} (maior data prevista entre os veículos).
              </p>
            )}
          </div>
          <div>
            <Label htmlFor={`${uid}-foro`} className="text-xs">Foro</Label>
            <Input
              id={`${uid}-foro`}
              className="h-11"
              defaultValue={info.foro ?? ""}
              disabled={!editavel}
              onBlur={(e) => e.target.value !== (info.foro ?? "") && patchInfo({ foro: e.target.value || null })}
            />
          </div>
        </div>

        <div>
          <Label htmlFor={`${uid}-observacoes`} className="text-xs">Observações</Label>
          <Textarea
            id={`${uid}-observacoes`}
            rows={2}
            defaultValue={info.observacoes ?? ""}
            disabled={!editavel}
            onBlur={(e) => e.target.value !== (info.observacoes ?? "") && patchInfo({ observacoes: e.target.value || null })}
          />
        </div>
      </Card>

      <Card className="overflow-hidden p-0">
        <div className="flex items-center gap-2 border-b border-border p-4">
          <FileText className="h-4 w-4" aria-hidden />
          <h3 className="text-base font-bold">Anexo I — relação dos veículos</h3>
          <span className="text-xs text-muted-foreground">Gerado da oportunidade, não é digitado.</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead className="bg-muted text-left text-xs font-bold uppercase tracking-wide">
              <tr>
                <th className="px-3 py-2">Prefixo</th>
                <th className="px-3 py-2">Placa</th>
                <th className="px-3 py-2">Renavam</th>
                <th className="px-3 py-2">Ano</th>
                <th className="px-3 py-2">Laudo</th>
                <th className="px-3 py-2 text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              {veiculos.map((v: any) => (
                <tr key={v.id} className="border-t border-border">
                  <td className="px-3 py-2 font-bold">{v.prefixo_frota || v.prefixo || "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{v.placa || "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{v.renavam || "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{v.ano_modelo ?? "—"}</td>
                  <td className="px-3 py-2">{v.laudo || "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatBRL(Number(v.valor_individual ?? 0))}</td>
                </tr>
              ))}
              {veiculos.length === 0 && (
                <tr>
                  <td className="px-3 py-6 text-center text-sm text-muted-foreground" colSpan={6}>
                    Nenhum veículo vinculado à oportunidade.
                  </td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-foreground bg-muted font-bold">
                <td className="px-3 py-2" colSpan={5}>
                  TOTAL · {veiculos.length} veículo(s)
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{formatBRL(totalAnexo)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>

      <Card className="space-y-3 p-4">
        <h3 className="text-base font-bold">Documentação do cliente</h3>
        <ul className="space-y-2">
          {itens.map((i) => (
            <li key={i.id} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <div className="text-sm font-bold">{i.documento}</div>
                <div className="text-xs text-muted-foreground">
                  Aplica-se a: {i.aplicavel_a === "NAO_APLICAVEL" ? "não aplicável" : i.aplicavel_a}
                </div>
                {i.arquivo_url ? (
                  <div className="mt-2">
                    <AnexoVisualizador caminho={i.arquivo_url} />
                  </div>
                ) : (
                  <div className="mt-1 text-xs text-muted-foreground">Sem arquivo anexado.</div>
                )}
              </div>
              <div>
                <Label htmlFor={`${uid}-situacao-${i.id}`} className="text-xs">Situação</Label>
                <select
                  id={`${uid}-situacao-${i.id}`}
                  className="h-11 w-full rounded-md border border-input bg-background px-3 text-base"
                  value={i.status}
                  disabled={!editavel}
                  onChange={(e) => patchDoc(i.id, { status: e.target.value })}
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {ITEM_STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end gap-2">
                <EntradaArquivo
                  accept="image/*,application/pdf"
                  size="sm"
                  desabilitado={!editavel || busy}
                  rotuloArquivo={i.arquivo_url ? "Substituir arquivo" : "Anexar arquivo"}
                  rotuloCamera="Fotografar documento"
                  onArquivos={(f) => {
                    const a = Array.from(f)[0];
                    if (a) enviarArquivoDoc(i, a);
                  }}
                />
              </div>
              <div className="sm:col-span-4">
                <Label htmlFor={`${uid}-doc-observacao-${i.id}`} className="text-xs">Observação</Label>
                <Input
                  id={`${uid}-doc-observacao-${i.id}`}
                  className="h-11"
                  defaultValue={i.observacao ?? ""}
                  disabled={!editavel}
                  onBlur={(e) => e.target.value !== (i.observacao ?? "") && patchDoc(i.id, { observacao: e.target.value || null })}
                />
              </div>
            </li>
          ))}
          {itens.length === 0 && <li className="text-sm text-muted-foreground">Nenhum documento no checklist.</li>}
        </ul>
      </Card>

      <Card className="space-y-3 p-4">
        <h3 className="text-base font-bold">Assinaturas</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor={`${uid}-enviado-assinatura`} className="text-xs">Enviado para assinatura em</Label>
            <Input
              id={`${uid}-enviado-assinatura`}
              className="h-11"
              type="date"
              defaultValue={info.enviado_assinatura_em ?? ""}
              disabled={!editavel}
              onBlur={(e) =>
                e.target.value !== (info.enviado_assinatura_em ?? "") &&
                patchInfo({ enviado_assinatura_em: e.target.value || null })
              }
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-assinatura-vendedora`} className="text-xs">Assinatura da vendedora</Label>
            <Input
              id={`${uid}-assinatura-vendedora`}
              className="h-11"
              type="date"
              defaultValue={info.assinatura_vendedora_em ?? ""}
              disabled={!editavel}
              onBlur={(e) =>
                e.target.value !== (info.assinatura_vendedora_em ?? "") &&
                patchInfo({ assinatura_vendedora_em: e.target.value || null })
              }
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-assinatura-compradora`} className="text-xs">Assinatura da compradora</Label>
            <Input
              id={`${uid}-assinatura-compradora`}
              className="h-11"
              type="date"
              defaultValue={info.assinatura_compradora_em ?? ""}
              disabled={!editavel}
              onBlur={(e) =>
                e.target.value !== (info.assinatura_compradora_em ?? "") &&
                patchInfo({ assinatura_compradora_em: e.target.value || null })
              }
            />
          </div>
        </div>

        <label
          className={`inline-flex h-12 w-full items-center gap-2 rounded-md border border-input px-3 text-sm font-semibold sm:w-auto ${
            editavel ? "cursor-pointer" : "opacity-60"
          }`}
        >
          <Upload className="h-4 w-4" />
          <span className="truncate">
            {info.contrato_assinado_url ? "Substituir PDF assinado" : "Anexar PDF assinado pelas duas partes"}
          </span>
          <input
            type="file"
            accept="application/pdf"
            className="hidden"
            disabled={!editavel || busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) enviarContratoAssinado(f);
            }}
          />
        </label>

        <div className="flex flex-wrap items-center gap-4">
          {info.minuta_url ? <AnexoVisualizador caminho={info.minuta_url} legenda="Minuta" /> : null}
          {info.contrato_assinado_url ? (
            <AnexoVisualizador caminho={info.contrato_assinado_url} legenda="Contrato assinado" />
          ) : (
            <span className="text-xs text-muted-foreground">Contrato assinado ainda não anexado.</span>
          )}
        </div>

        {editavel && (
          <div className="space-y-2 border-t border-border pt-4">
            <Label htmlFor="obs-contrato">Observações da conclusão</Label>
            <Textarea id="obs-contrato" rows={3} value={comentario} onChange={(e) => setComentario(e.target.value)} />
            <span
              className="inline-flex w-full sm:w-auto"
              title={podeConcluir ? undefined : `Pendências: ${bloqueios.join(", ")}.`}
            >
              <Button className="h-12 w-full sm:w-auto" disabled={!podeConcluir || busy} onClick={concluir}>
                {busy ? "Concluindo…" : "Concluir contrato"}
              </Button>
            </span>
          </div>
        )}
        {concluido && <p className="text-sm text-muted-foreground">Contrato concluído.</p>}
      </Card>
    </div>
  );
}

function Leitura({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <div className="text-xs uppercase text-muted-foreground">{label}</div>
      <div className="text-base font-bold">{valor}</div>
    </div>
  );
}
