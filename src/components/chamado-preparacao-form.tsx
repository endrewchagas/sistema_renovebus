import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CalendarClock, FileText } from "lucide-react";
import { useProfile } from "@/hooks/use-profile";
import { podeEditar } from "@/lib/perfis";
import { formatBRL, formatDate } from "@/lib/format";
import { uploadComprovante } from "@/lib/comprovantes";
import { AnexoVisualizador } from "@/components/anexo-visualizador";
import { EntradaArquivo } from "@/components/entrada-arquivo";
import { comprimirImagem } from "@/lib/comprimir-imagem";
import { invalidarProcesso } from "@/lib/invalidar";

export function ChamadoPreparacaoForm({ chamadoId, concluido }: { chamadoId: string; concluido: boolean }) {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const editavel = podeEditar(profile?.perfil, "manutencao") && !concluido;
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [comentario, setComentario] = useState("");
  const [modalAberto, setModalAberto] = useState(false);
  const [novaData, setNovaData] = useState("");
  const [motivo, setMotivo] = useState("");
  const [salvandoData, setSalvandoData] = useState(false);
  const [enviando, setEnviando] = useState<string | null>(null);

  const itens = useQuery({
    queryKey: ["chamado", chamadoId, "preparacao"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("preparacao_itens")
        .select("id,codigo,titulo,severidade,servico,custo_estimado,custo_realizado,executado,observacao,ordem,laudo_item_id")
        .eq("chamado_id", chamadoId)
        .order("ordem", { ascending: true });
      if (error) throw error;
      const rows = data ?? [];
      const ids = rows.map((r: any) => r.id);
      let fotos: Record<string, string[]> = {};
      if (ids.length) {
        const { data: anexos } = await supabase
          .from("anexos")
          .select("entidade_id,arquivo_url")
          .eq("entidade_tipo", "preparacao_item")
          .eq("tipo", "FOTO")
          .in("entidade_id", ids);
        (anexos ?? []).forEach((a: any) => {
          fotos[a.entidade_id] ??= [];
          fotos[a.entidade_id].push(a.arquivo_url);
        });
      }
      const laudoIds = Array.from(new Set(rows.map((r: any) => r.laudo_item_id).filter(Boolean))) as string[];
      const origem: Record<string, any> = {};
      if (laudoIds.length) {
        const [{ data: oi }, { data: links }] = await Promise.all([
          supabase
            .from("orcamento_itens")
            .select("id,tipo_servico,observacao,classificacao_custo,valor")
            .in("id", laudoIds),
          supabase.from("orcamento_item_anexos").select("orcamento_item_id,anexo_id").in("orcamento_item_id", laudoIds),
        ]);
        const anexoIds = Array.from(new Set((links ?? []).map((l: any) => l.anexo_id)));
        const urlPorAnexo: Record<string, string> = {};
        if (anexoIds.length) {
          const { data: ax } = await supabase.from("anexos").select("id,arquivo_url").in("id", anexoIds);
          (ax ?? []).forEach((a: any) => {
            urlPorAnexo[a.id] = a.arquivo_url;
          });
        }
        (oi ?? []).forEach((o: any) => {
          origem[o.id] = {
            descricao: o.tipo_servico,
            observacao: o.observacao,
            estado: o.classificacao_custo === "CUSTO_MANUTENCAO" ? "Custo de manutenção" : "Custo comercial",
            valor: o.valor,
            fotos: (links ?? [])
              .filter((l: any) => l.orcamento_item_id === o.id)
              .map((l: any) => urlPorAnexo[l.anexo_id])
              .filter(Boolean),
          };
        });
      }

      return { rows, fotos, origem };
    },
  });

  const laudo = useQuery({
    queryKey: ["chamado", chamadoId, "laudo-origem"],
    queryFn: async () => {
      const { data: ch } = await supabase.from("chamados").select("veiculo_id").eq("id", chamadoId).maybeSingle();
      if (!ch?.veiculo_id) return null;
      const { data: o } = await supabase
        .from("orcamentos")
        .select("id,data_orcamento,parecer_tecnico,responsavel_id,concluido_em,valor_total,chamado_id")
        .eq("veiculo_id", ch.veiculo_id)
        .eq("status", "CONCLUIDO")
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!o) return null;
      let inspetor: string | null = null;
      let responsavel: string | null = null;
      const ids: string[] = [];
      let solicitanteId: string | null = null;
      if (o.chamado_id) {
        const { data: chOrc } = await supabase
          .from("chamados")
          .select("solicitante_id,responsavel_id")
          .eq("id", o.chamado_id)
          .maybeSingle();
        solicitanteId = (chOrc as any)?.responsavel_id ?? (chOrc as any)?.solicitante_id ?? null;
      }
      if (o.responsavel_id) ids.push(o.responsavel_id);
      if (solicitanteId) ids.push(solicitanteId);
      if (ids.length) {
        const { data: pf } = await supabase.from("profiles").select("id,nome").in("id", ids);
        const nome = (uid: string | null) => (uid ? ((pf ?? []).find((x: any) => x.id === uid)?.nome ?? null) : null);
        responsavel = nome(o.responsavel_id);
        inspetor = nome(solicitanteId);
      }
      return { ...o, inspetor, responsavel };
    },
  });

  const programacao = useQuery({
    queryKey: ["chamado", chamadoId, "prep-info"],
    queryFn: async () => {
      const { data: info } = await supabase
        .from("chamado_preparacao_info")
        .select("data_inicio,data_prevista_entrega,data_conclusao_real,oficina,observacoes")
        .eq("chamado_id", chamadoId)
        .maybeSingle();

      const { data: ch } = await supabase
        .from("chamados")
        .select("veiculo_id,oportunidade_id")
        .eq("id", chamadoId)
        .maybeSingle();

      let quitacaoEm: string | null = null;
      if (ch?.veiculo_id) {
        let query = supabase
          .from("recebimentos")
          .select("data_recebimento,veiculo_id,oportunidade_id")
          .eq("tipo", "QUITACAO")
          .order("data_recebimento", { ascending: false })
          .limit(1);
        const oportunidadeId = (ch as any).oportunidade_id;
        query = oportunidadeId
          ? query.or(`oportunidade_id.eq.${oportunidadeId},veiculo_id.eq.${ch.veiculo_id}`)
          : query.eq("veiculo_id", ch.veiculo_id);
        const { data: rec } = await query.maybeSingle();
        quitacaoEm = rec?.data_recebimento ?? null;
      }

      const { data: hist } = await supabase
        .from("prep_data_prevista_historico")
        .select("id,data_anterior,data_nova,motivo,created_at")
        .eq("chamado_id", chamadoId)
        .order("created_at", { ascending: false });

      return { info: info ?? null, quitacaoEm, historico: hist ?? [] };
    },
  });

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["chamado", chamadoId] }), invalidarProcesso(qc)]);

  async function patch(id: string, values: Record<string, unknown>) {
    const { error } = await supabase.from("preparacao_itens").update(values as never).eq("id", id);
    if (error) return toast.error(error.message);
    refresh();
  }

  async function patchInfo(values: Record<string, unknown>) {
    const { error } = await supabase
      .from("chamado_preparacao_info")
      .upsert({ chamado_id: chamadoId, ...values } as never, { onConflict: "chamado_id" });
    if (error) return toast.error(error.message);
    refresh();
  }

  async function salvarDataPrevista() {
    if (!novaData) return toast.error("Informe a nova data prevista de entrega.");
    setSalvandoData(true);
    const { error } = await supabase.rpc("definir_data_prevista_entrega" as any, {
      p_chamado: chamadoId,
      p_data: novaData,
      p_motivo: motivo.trim() || null,
    });
    setSalvandoData(false);
    if (error) return toast.error(error.message);
    toast.success("Data prevista de entrega registrada.");
    setModalAberto(false);
    setMotivo("");
    invalidarProcesso(qc);
  }

  async function anexarFoto(itemId: string, bruto: File | null) {
    if (!bruto || !profile) return;
    setEnviando(itemId);
    try {
      const file = await comprimirImagem(bruto);
      const path = await uploadComprovante(file, profile.id, chamadoId, "FOTO_PREPARACAO");
      const { error } = await supabase.from("anexos").insert({
        entidade_tipo: "preparacao_item",
        entidade_id: itemId,
        arquivo_url: path,
        tipo: "FOTO",
        enviado_por: profile.id,
      } as never);
      if (error) throw error;
      toast.success("Evidência anexada.");
      refresh();
    } catch (e: any) {
      toast.error(e.message ?? "Falha ao anexar a foto.");
    } finally {
      setEnviando(null);
    }
  }

  async function concluir() {
    setBusy(true);
    const { error } = await supabase.rpc("concluir_chamado_area" as any, {
      p_chamado: chamadoId,
      p_comentario: comentario || null,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Preparação concluída e custo realizado gravado no veículo.");
    invalidarProcesso(qc);
  }

  const rows = itens.data?.rows ?? [];
  const fotos = itens.data?.fotos ?? {};
  const origem = itens.data?.origem ?? {};
  const l: any = laudo.data;
  const info = programacao.data?.info;
  const historico = programacao.data?.historico ?? [];
  const orcado = rows.reduce((s: number, i: any) => s + Number(i.custo_estimado ?? 0), 0);
  const realizado = rows.reduce((s: number, i: any) => s + Number(i.custo_realizado ?? 0), 0);
  const feitos = rows.filter((i: any) => i.executado).length;
  const semFoto = rows.filter((i: any) => i.executado && (fotos[i.id] ?? []).length === 0).length;
  const motivoBloqueio = !info?.data_prevista_entrega
    ? "Informe a data prevista de entrega antes de concluir."
    : semFoto > 0
      ? `${semFoto} item(ns) executados sem evidência fotográfica.`
      : undefined;

  return (
    <Card className="p-4 space-y-4">
      <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold">Laudo de vistoria (origem dos serviços)</h3>
          {l?.id && (
            <Button asChild variant="outline" className="h-11">
              <Link to={"/orcamentos/$id" as never} params={{ id: l.id } as never}>
                <FileText className="mr-2 h-4 w-4" aria-hidden />
                Abrir laudo completo
              </Link>
            </Button>
          )}
        </div>
        {l ? (
          <>
            <div className="grid gap-3 text-sm sm:grid-cols-4">
              <div>
                <span className="block text-xs font-medium text-muted-foreground">Data do laudo</span>
                <div className="font-semibold">{l.data_orcamento ? formatDate(l.data_orcamento) : "—"}</div>
              </div>
              <div>
                <span className="block text-xs font-medium text-muted-foreground">Inspetor</span>
                <div className="font-semibold">{l.inspetor ?? "—"}</div>
              </div>
              <div>
                <span className="block text-xs font-medium text-muted-foreground">Precificado por</span>
                <div className="font-semibold">
                  {l.responsavel ?? "—"}
                  {l.concluido_em ? ` · ${formatDate(l.concluido_em)}` : ""}
                </div>
              </div>
              <div>
                <span className="block text-xs font-medium text-muted-foreground">Valor do laudo</span>
                <div className="font-semibold tabular-nums">{formatBRL(Number(l.valor_total ?? 0))}</div>
              </div>
            </div>
            {l.parecer_tecnico && (
              <p className="text-sm text-muted-foreground">
                <strong>Parecer técnico:</strong> {l.parecer_tecnico}
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            Nenhum laudo de vistoria concluído foi localizado para este veículo.
          </p>
        )}
      </div>

      <div className="rounded-lg border border-border p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold">Programação da preparação</h3>
          {editavel && (
            <Button
              variant="outline"
              className="h-11"
              onClick={() => {
                setNovaData(info?.data_prevista_entrega ?? "");
                setModalAberto(true);
              }}
            >
              <CalendarClock className="mr-2 h-4 w-4" aria-hidden />
              {info?.data_prevista_entrega ? "Alterar data prevista" : "Definir data prevista"}
            </Button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <span className="block text-xs font-medium text-muted-foreground">Liberada em (quitação)</span>
            <div className="flex h-11 items-center text-sm font-semibold">
              {programacao.data?.quitacaoEm ? formatDate(programacao.data.quitacaoEm) : "—"}
            </div>
          </div>
          <div>
            <Label htmlFor={`${uid}-data-inicio`} className="text-xs">Data de início</Label>
            <Input
              id={`${uid}-data-inicio`}
              className="h-11"
              type="date"
              defaultValue={info?.data_inicio ?? ""}
              disabled={!editavel}
              onBlur={(e) => patchInfo({ data_inicio: e.target.value || null })}
            />
          </div>
          <div className="rounded-md bg-muted p-2">
            <span className="block text-xs font-medium text-muted-foreground">Data prevista de entrega</span>
            <div className="text-lg font-bold tabular-nums">
              {info?.data_prevista_entrega ? formatDate(info.data_prevista_entrega) : "Não definida"}
            </div>
          </div>
          <div>
            <Label htmlFor={`${uid}-oficina`} className="text-xs">Oficina</Label>
            <Input
              id={`${uid}-oficina`}
              className="h-11"
              defaultValue={info?.oficina ?? ""}
              disabled={!editavel}
              onBlur={(e) => patchInfo({ oficina: e.target.value || null })}
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <Label htmlFor={`${uid}-observacoes-programacao`} className="text-xs">Observações da programação</Label>
            <Input
              id={`${uid}-observacoes-programacao`}
              className="h-11"
              defaultValue={info?.observacoes ?? ""}
              disabled={!editavel}
              onBlur={(e) => patchInfo({ observacoes: e.target.value || null })}
            />
          </div>
        </div>

        {info?.data_conclusao_real && (
          <p className="text-sm text-muted-foreground">
            Concluída em <strong>{formatDate(info.data_conclusao_real)}</strong>.
          </p>
        )}

        {historico.length > 0 && (
          <ul className="space-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
            {historico.map((h: any) => (
              <li key={h.id}>
                {formatDate(h.created_at)} · de {h.data_anterior ? formatDate(h.data_anterior) : "—"} para{" "}
                {formatDate(h.data_nova)} · {h.motivo}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold">Itens de preparação (serviços do orçamento)</h3>
          <p className="text-sm text-muted-foreground">{feitos} de {rows.length} executados</p>
        </div>
        <div className="rounded-md bg-muted px-3 py-2 text-sm tabular-nums">
          Orçado: <strong>{formatBRL(orcado)}</strong> · Realizado: <strong>{formatBRL(realizado)}</strong>
        </div>
      </div>

      <div className="space-y-3">
        {rows.map((i: any) => {
          const evidencias = fotos[i.id] ?? [];
          const orig: any = i.laudo_item_id ? origem[i.laudo_item_id] : null;
          return (
            <div key={i.id} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="sm:col-span-2">
                <div className="text-sm font-bold">{i.codigo ? `${i.codigo} · ` : ""}{i.titulo}</div>
                <div className="text-xs text-muted-foreground">
                  Severidade: {i.severidade ?? "—"} · Orçado: {formatBRL(i.custo_estimado ?? 0)}
                  {i.servico ? ` · ${i.servico}` : ""}
                </div>
              </div>
              <div>
                <Label htmlFor={`${uid}-custo-${i.id}`} className="text-xs">Custo realizado (R$)</Label>
                <Input
                  id={`${uid}-custo-${i.id}`}
                  className="h-11"
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  defaultValue={i.custo_realizado ?? ""}
                  disabled={!editavel}
                  onBlur={(e) => patch(i.id, { custo_realizado: e.target.value === "" ? null : Number(e.target.value) })}
                />
              </div>
              <div className="flex items-end gap-2">
                <label className="inline-flex h-11 items-center gap-2 text-sm font-semibold">
                  <Checkbox
                    checked={!!i.executado}
                    disabled={!editavel}
                    onCheckedChange={(v) => patch(i.id, { executado: v === true })}
                  />
                  Executado
                </label>
              </div>
              <div className="sm:col-span-2 lg:col-span-2">
                <span className="block text-xs font-medium text-muted-foreground">Evidência fotográfica</span>
                <div className="flex flex-wrap items-center gap-2">
                  {evidencias.map((caminho, idx) => (
                    <AnexoVisualizador
                      key={caminho + idx}
                      caminho={caminho}
                      legenda={`Evidência ${idx + 1}`}
                    />
                  ))}
                  {editavel && (
                    <EntradaArquivo
                      accept="image/*"
                      size="sm"
                      desabilitado={enviando === i.id}
                      rotuloArquivo={enviando === i.id ? "Enviando…" : "Anexar foto"}
                      rotuloCamera="Tirar foto"
                      onArquivos={(f) => anexarFoto(i.id, Array.from(f)[0] ?? null)}
                    />
                  )}
                  {evidencias.length === 0 && i.executado && (
                    <span className="text-xs font-medium text-status-aguardando">
                      Foto obrigatória
                    </span>
                  )}
                </div>
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                {orig ? (
                  <details className="rounded-md border border-border bg-muted/40 p-2">
                    <summary className="cursor-pointer text-sm font-semibold">Laudo de origem (diagnóstico)</summary>
                    <div className="mt-2 space-y-2 text-sm">
                      <div>
                        <span className="text-xs text-muted-foreground">Serviço diagnosticado: </span>
                        <strong>{orig.descricao ?? "—"}</strong>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Estado da vistoria: {i.severidade ?? "—"} · {orig.estado} · Valor precificado:{" "}
                        {formatBRL(Number(orig.valor ?? 0))}
                      </div>
                      {orig.observacao && (
                        <p className="text-sm">
                          <span className="text-xs text-muted-foreground">Observação da vistoria: </span>
                          {orig.observacao}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        {orig.fotos.length ? (
                          orig.fotos.map((c: string, idx: number) => (
                            <AnexoVisualizador key={c + idx} caminho={c} legenda={`Vistoria ${idx + 1}`} />
                          ))
                        ) : (
                          <span className="text-xs text-muted-foreground">Sem fotos na vistoria.</span>
                        )}
                      </div>
                    </div>
                  </details>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Item sem vínculo com o laudo de vistoria — diagnóstico de origem indisponível.
                  </p>
                )}
              </div>
              <div className="sm:col-span-2 lg:col-span-2">
                <Label htmlFor={`${uid}-observacao-${i.id}`} className="text-xs">Observação</Label>
                <Input
                  id={`${uid}-observacao-${i.id}`}
                  className="h-11"
                  defaultValue={i.observacao ?? ""}
                  disabled={!editavel}
                  onBlur={(e) => e.target.value !== (i.observacao ?? "") && patch(i.id, { observacao: e.target.value || null })}
                />
              </div>
            </div>
          );
        })}
        {rows.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nenhum serviço de manutenção encontrado no orçamento deste veículo.
          </p>
        )}
      </div>

      {editavel && (
        <div className="space-y-2 border-t border-border pt-4">
          <Label htmlFor="obs-prep">Observações da conclusão</Label>
          <Textarea id="obs-prep" rows={3} value={comentario} onChange={(e) => setComentario(e.target.value)} />
          <span className="inline-flex w-full sm:w-auto" title={motivoBloqueio}>
            <Button className="h-12 w-full sm:w-auto" disabled={busy || !!motivoBloqueio} onClick={concluir}>
              Concluir preparação
            </Button>
          </span>
          {motivoBloqueio && (
            <p className="text-xs font-medium text-status-aguardando">{motivoBloqueio}</p>
          )}
        </div>
      )}

      <Dialog open={modalAberto} onOpenChange={setModalAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {info?.data_prevista_entrega ? "Alterar data prevista de entrega" : "Definir data prevista de entrega"}
            </DialogTitle>
            <DialogDescription>
              Informe quando a preparação do veículo deve estar concluída. O Comercial e o Gerente
              Comercial são notificados da data registrada.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label htmlFor={`${uid}-nova-data-prevista`} className="text-xs">Nova data prevista</Label>
              <Input id={`${uid}-nova-data-prevista`} className="h-11" type="date" value={novaData} onChange={(e) => setNovaData(e.target.value)} />
            </div>
            {info?.data_prevista_entrega && (
              <div>
                <Label htmlFor={`${uid}-motivo-alteracao`} className="text-xs">Motivo da alteração (obrigatório)</Label>
                <Textarea id={`${uid}-motivo-alteracao`} rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
                <p className="mt-1 text-xs text-muted-foreground">
                  O Comercial e o Gerente Comercial são notificados da alteração.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button className="h-12" disabled={salvandoData} onClick={salvarDataPrevista}>
              {salvandoData ? "Salvando…" : "Salvar data"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
