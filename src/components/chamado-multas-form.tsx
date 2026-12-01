import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Plus, Trash2, AlertTriangle } from "lucide-react";
import { EntradaArquivo } from "@/components/entrada-arquivo";
import { useProfile } from "@/hooks/use-profile";
import { podeEditar } from "@/lib/perfis";
import { formatBRL } from "@/lib/format";
import { ITEM_STATUS_LABEL, DEBITO_TIPOS, DEBITO_TIPO_LABEL } from "@/lib/trilhas";
import { useAnexoChamado } from "@/hooks/use-anexo-chamado";
import { AnexoVisualizador } from "@/components/anexo-visualizador";
import { invalidarProcesso } from "@/lib/invalidar";

const STATUSES = ["PENDENTE", "EM_ANDAMENTO", "CONCLUIDO"] as const;

export function ChamadoMultasForm({ chamadoId, concluido }: { chamadoId: string; concluido: boolean }) {
  const uid = useId();
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const editavel = podeEditar(profile?.perfil, "multas_debitos") && !concluido;
  const [busy, setBusy] = useState(false);
  const { enviar, enviando } = useAnexoChamado(chamadoId);
  const [comentario, setComentario] = useState("");

  const itens = useQuery({
    queryKey: ["chamado", chamadoId, "debitos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("debitos_itens")
        .select("id,tipo,orgao,uf,valor,forma_pagamento,status,comprovante_url,observacao,ordem")
        .eq("chamado_id", chamadoId)
        .order("ordem", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const info = useQuery({
    queryKey: ["chamado", chamadoId, "multas-info"],
    queryFn: async () => {
      const { data } = await supabase
        .from("chamado_multas_info")
        .select("chamado_id,bloqueio_impeditivo,bloqueio_descricao,observacoes")
        .eq("chamado_id", chamadoId)
        .maybeSingle();
      return data;
    },
  });

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["chamado", chamadoId] }), invalidarProcesso(qc)]);

  async function addItem() {
    const { error } = await supabase.from("debitos_itens").insert({
      chamado_id: chamadoId,
      tipo: "MULTA",
      valor: 0,
      ordem: itens.data?.length ?? 0,
    });
    if (error) return toast.error(error.message);
    refresh();
  }

  async function patch(id: string, values: Record<string, unknown>) {
    const { error } = await supabase.from("debitos_itens").update(values as never).eq("id", id);
    if (error) return toast.error(error.message);
    refresh();
  }

  async function remover(id: string) {
    const { error } = await supabase.from("debitos_itens").delete().eq("id", id);
    if (error) return toast.error(error.message);
    refresh();
  }

  async function patchInfo(values: Record<string, unknown>) {
    const { error } = await supabase
      .from("chamado_multas_info")
      .upsert({ chamado_id: chamadoId, ...values } as never, { onConflict: "chamado_id" });
    if (error) return toast.error(error.message);
    refresh();
  }

  async function anexarComprovante(id: string, bruto: File | undefined) {
    await enviar(bruto, "COMPROVANTE_DEBITO", {
      sucesso: "Comprovante anexado.",
      aoEnviar: async (path) => {
        await patch(id, { comprovante_url: path });
      },
    });
  }

  async function concluir() {
    setBusy(true);
    const { error } = await supabase.rpc("concluir_chamado_area" as any, {
      p_chamado: chamadoId,
      p_comentario: comentario || null,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Chamado de multas e débitos concluído.");
    invalidarProcesso(qc);
  }

  const total = (itens.data ?? []).reduce((s: number, i: any) => s + Number(i.valor ?? 0), 0);
  const bloqueio = info.data?.bloqueio_impeditivo ?? false;

  return (
    <Card className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold">Pendências de multas e débitos</h3>
        <div className="rounded-md bg-muted px-3 py-2 text-sm font-bold tabular-nums">
          Total: {formatBRL(total)}
        </div>
      </div>

      <div className="space-y-3">
        {(itens.data ?? []).map((i: any) => (
          <div key={i.id} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2 lg:grid-cols-6">
            <div>
              <Label htmlFor={`${uid}-tipo-${i.id}`} className="text-xs">Tipo</Label>
              <select
                id={`${uid}-tipo-${i.id}`}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-base"
                value={i.tipo}
                disabled={!editavel}
                onChange={(e) => patch(i.id, { tipo: e.target.value })}
              >
                {DEBITO_TIPOS.map((t) => (
                  <option key={t} value={t}>{DEBITO_TIPO_LABEL[t]}</option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor={`${uid}-orgao-${i.id}`} className="text-xs">Órgão</Label>
              <Input id={`${uid}-orgao-${i.id}`} className="h-11" defaultValue={i.orgao ?? ""} disabled={!editavel}
                onBlur={(e) => e.target.value !== (i.orgao ?? "") && patch(i.id, { orgao: e.target.value || null })} />
            </div>
            <div>
              <Label htmlFor={`${uid}-uf-${i.id}`} className="text-xs">UF</Label>
              <Input id={`${uid}-uf-${i.id}`} className="h-11" maxLength={2} defaultValue={i.uf ?? ""} disabled={!editavel}
                onBlur={(e) => patch(i.id, { uf: e.target.value.toUpperCase() || null })} />
            </div>
            <div>
              <Label htmlFor={`${uid}-valor-${i.id}`} className="text-xs">Valor (R$)</Label>
              <Input id={`${uid}-valor-${i.id}`} className="h-11" type="number" step="0.01" inputMode="decimal" defaultValue={i.valor ?? 0} disabled={!editavel}
                onBlur={(e) => patch(i.id, { valor: Number(e.target.value) || 0 })} />
            </div>
            <div>
              <Label htmlFor={`${uid}-forma-${i.id}`} className="text-xs">Pagamento aceito</Label>
              <Input id={`${uid}-forma-${i.id}`} className="h-11" defaultValue={i.forma_pagamento ?? ""} disabled={!editavel}
                onBlur={(e) => patch(i.id, { forma_pagamento: e.target.value || null })} />
            </div>
            <div>
              <Label htmlFor={`${uid}-status-${i.id}`} className="text-xs">Situação</Label>
              <select
                id={`${uid}-status-${i.id}`}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-base"
                value={i.status}
                disabled={!editavel}
                onChange={(e) => patch(i.id, { status: e.target.value })}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>{ITEM_STATUS_LABEL[s]}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-6">
              {i.comprovante_url ? (
                <AnexoVisualizador caminho={i.comprovante_url} />
              ) : (
                <span className="text-xs text-muted-foreground">Sem comprovante</span>
              )}
              {editavel && (
                <EntradaArquivo
                  accept="image/*,application/pdf"
                  size="sm"
                  desabilitado={busy || enviando}
                  rotuloArquivo="Comprovante"
                  rotuloCamera="Fotografar comprovante"
                  onArquivos={(f) => anexarComprovante(i.id, Array.from(f)[0])}
                />
              )}
              {editavel && (
                <Button variant="ghost" size="icon" className="ml-auto h-11 w-11" aria-label="Remover pendência" onClick={() => remover(i.id)}>
                  <Trash2 className="h-5 w-5" />
                </Button>
              )}
            </div>
          </div>
        ))}
        {(itens.data ?? []).length === 0 && <p className="text-sm text-muted-foreground">Nenhuma pendência registrada.</p>}
      </div>

      {editavel && (
        <Button variant="outline" className="h-11" onClick={addItem}>
          <Plus className="mr-1 h-4 w-4" /> Adicionar pendência
        </Button>
      )}

      <div className="space-y-2 rounded-lg border border-border p-3">
        <span className="block text-sm font-bold">Existe bloqueio impeditivo de transferência?</span>
        <div className="flex gap-2">
          <Button
            type="button"
            variant={bloqueio ? "default" : "outline"}
            className="h-11"
            disabled={!editavel}
            onClick={() => patchInfo({ bloqueio_impeditivo: true })}
          >
            Sim
          </Button>
          <Button
            type="button"
            variant={!bloqueio ? "default" : "outline"}
            className="h-11"
            disabled={!editavel}
            onClick={() => patchInfo({ bloqueio_impeditivo: false, bloqueio_descricao: null })}
          >
            Não
          </Button>
        </div>
        {bloqueio && (
          <>
            <Textarea
              rows={3}
              placeholder="Descreva o bloqueio impeditivo (obrigatório)"
              defaultValue={info.data?.bloqueio_descricao ?? ""}
              disabled={!editavel}
              onBlur={(e) => patchInfo({ bloqueio_descricao: e.target.value || null })}
            />
            <p className="flex items-center gap-2 text-sm font-semibold text-status-reprovado-foreground">
              <AlertTriangle className="h-4 w-4" /> O chamado não pode ser concluído enquanto houver bloqueio impeditivo.
            </p>
          </>
        )}
      </div>

      {editavel && (
        <div className="space-y-2 border-t border-border pt-4">
          <Label htmlFor="obs-multas">Observações da conclusão</Label>
          <Textarea id="obs-multas" rows={3} value={comentario} onChange={(e) => setComentario(e.target.value)} />
          <Button className="h-12 w-full sm:w-auto" disabled={busy || bloqueio} onClick={concluir}>
            Concluir chamado de multas e débitos
          </Button>
        </div>
      )}
    </Card>
  );
}
