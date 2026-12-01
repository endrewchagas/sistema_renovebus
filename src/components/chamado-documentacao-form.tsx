import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { AlertCircle, Plus, Trash2 } from "lucide-react";
import { EntradaArquivo } from "@/components/entrada-arquivo";
import { useProfile } from "@/hooks/use-profile";
import { podeEditar } from "@/lib/perfis";
import { ITEM_STATUS_LABEL } from "@/lib/trilhas";
import { useAnexoChamado } from "@/hooks/use-anexo-chamado";
import { AnexoVisualizador } from "@/components/anexo-visualizador";
import { invalidarProcesso } from "@/lib/invalidar";

const STATUSES = ["PENDENTE", "EM_ANDAMENTO", "CONCLUIDO"] as const;

export function ChamadoDocumentacaoForm({
  chamadoId,
  concluido,
}: {
  chamadoId: string;
  concluido: boolean;
}) {
  const uid = useId();
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const editavel = podeEditar(profile?.perfil, "documentacao") && !concluido;
  const [novo, setNovo] = useState({ orgao: "", uf: "" });
  const [obs, setObs] = useState("");
  const [busy, setBusy] = useState(false);
  const { enviar, enviando } = useAnexoChamado(chamadoId);
  const [conclusionError, setConclusionError] = useState<string | null>(null);

  const itens = useQuery({
    queryKey: ["chamado", chamadoId, "doc-itens"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("documentacao_itens")
        .select("id,orgao,uf,status,concluido_em,observacao,ordem")
        .eq("chamado_id", chamadoId)
        .order("ordem", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const docs = useQuery({
    queryKey: ["chamado", chamadoId, "doc-anexos"],
    queryFn: async () => {
      const { data } = await supabase
        .from("anexos")
        .select("id,arquivo_url,legenda,criado_em")
        .eq("entidade_tipo", "chamado_documentacao")
        .eq("entidade_id", chamadoId)
        .order("criado_em", { ascending: true });
      return data ?? [];
    },
  });

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["chamado", chamadoId] }), invalidarProcesso(qc)]);

  async function addItem() {
    if (!novo.orgao.trim()) return toast.error("Informe o órgão.");
    const { error } = await supabase.from("documentacao_itens").insert({
      chamado_id: chamadoId,
      orgao: novo.orgao.trim(),
      uf: novo.uf.trim().toUpperCase() || null,
      ordem: itens.data?.length ?? 0,
    });
    if (error) return toast.error(error.message);
    setNovo({ orgao: "", uf: "" });
    setConclusionError(null);
    refresh();
  }

  async function patch(id: string, values: Record<string, unknown>) {
    const { error } = await supabase.from("documentacao_itens").update(values as never).eq("id", id);

    if (error) return toast.error(error.message);
    refresh();
  }

  async function remover(id: string) {
    const { error } = await supabase.from("documentacao_itens").delete().eq("id", id);
    if (error) return toast.error(error.message);
    refresh();
  }

  async function enviarDocs(files: FileList | File[] | null) {
    await enviar(files, "DOCUMENTO_ORGAO", {
      sucesso: "Documentos anexados.",
      aoEnviar: async (path, file) => {
        const { error } = await supabase.from("anexos").insert({
          entidade_tipo: "chamado_documentacao",
          entidade_id: chamadoId,
          arquivo_url: path,
          tipo: "DOCUMENTO",
          legenda: file.name,
          enviado_por: profile!.id,
        });
        if (error) throw error;
      },
    });
  }

  async function concluir() {
    const checklist = itens.data ?? [];
    if (checklist.length === 0) {
      const message = "Adicione ao menos um órgão ao checklist antes de concluir.";
      setConclusionError(message);
      toast.error(message);
      return;
    }

    const pendentes = checklist.filter((item: any) => item.status !== "CONCLUIDO").length;
    if (pendentes > 0) {
      const message = `Marque ${pendentes} item(ns) do checklist como Concluído antes de finalizar.`;
      setConclusionError(message);
      toast.error(message);
      return;
    }

    setConclusionError(null);
    setBusy(true);
    const { error } = await supabase.rpc("concluir_chamado_area" as any, {
      p_chamado: chamadoId,
      p_comentario: obs || null,
    });
    setBusy(false);
    if (error) {
      setConclusionError(error.message);
      return toast.error(error.message);
    }
    toast.success("Chamado de documentação concluído.");
    invalidarProcesso(qc);
  }

  const total = itens.data?.length ?? 0;
  const ok = (itens.data ?? []).filter((i: any) => i.status === "CONCLUIDO").length;

  return (
    <Card className="p-4 space-y-4">
      <div>
        <h3 className="text-base font-bold">Checklist de baixas por órgão</h3>
        <p className="text-sm text-muted-foreground">
          {ok} de {total} concluídos. O chamado só é concluído com todos os itens em Concluído.
        </p>
      </div>

      <div className="space-y-3">
        {(itens.data ?? []).map((i: any) => (
          <div key={i.id} className="rounded-lg border border-border p-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="lg:col-span-2">
              <Label htmlFor={`${uid}-orgao-${i.id}`} className="text-xs">Órgão</Label>
              <Input
                id={`${uid}-orgao-${i.id}`}
                className="h-11"
                defaultValue={i.orgao}
                disabled={!editavel}
                onBlur={(e) => e.target.value !== i.orgao && patch(i.id, { orgao: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor={`${uid}-uf-${i.id}`} className="text-xs">UF</Label>
              <Input
                id={`${uid}-uf-${i.id}`}
                className="h-11"
                maxLength={2}
                defaultValue={i.uf ?? ""}
                disabled={!editavel}
                onBlur={(e) => e.target.value.toUpperCase() !== (i.uf ?? "") && patch(i.id, { uf: e.target.value.toUpperCase() || null })}
              />
            </div>
            <div>
              <Label htmlFor={`${uid}-status-${i.id}`} className="text-xs">Situação</Label>
              <select
                id={`${uid}-status-${i.id}`}
                className="h-11 w-full rounded-md border border-input bg-background px-3 text-base"
                value={i.status}
                disabled={!editavel}
                onChange={(e) =>
                  patch(i.id, {
                    status: e.target.value,
                    concluido_em:
                      e.target.value === "CONCLUIDO"
                        ? (i.concluido_em ?? new Date().toISOString().slice(0, 10))
                        : null,
                  })
                }
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {ITEM_STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <Label htmlFor={`${uid}-conclusao-${i.id}`} className="text-xs">Conclusão</Label>
                <Input
                  id={`${uid}-conclusao-${i.id}`}
                  type="date"
                  className="h-11"
                  defaultValue={i.concluido_em ?? ""}
                  disabled={!editavel}
                  onBlur={(e) => patch(i.id, { concluido_em: e.target.value || null })}
                />
              </div>
              {editavel && (
                <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Remover item" onClick={() => remover(i.id)}>
                  <Trash2 className="h-5 w-5" />
                </Button>
              )}
            </div>
            <div className="sm:col-span-2 lg:col-span-5">
              <Label htmlFor={`${uid}-obs-item-${i.id}`} className="text-xs">Observação do item</Label>
              <Input
                id={`${uid}-obs-item-${i.id}`}
                className="h-11"
                defaultValue={i.observacao ?? ""}
                disabled={!editavel}
                onBlur={(e) => e.target.value !== (i.observacao ?? "") && patch(i.id, { observacao: e.target.value || null })}
              />
            </div>
          </div>
        ))}
        {total === 0 && <p className="text-sm text-muted-foreground">Nenhum item no checklist.</p>}
      </div>

      {editavel && (
        <div className="flex flex-wrap items-end gap-2 rounded-lg bg-muted p-3">
          <div className="flex-1 min-w-40">
            <Label htmlFor={`${uid}-novo-orgao`} className="text-xs">Novo órgão</Label>
            <Input id={`${uid}-novo-orgao`} className="h-11" value={novo.orgao} onChange={(e) => setNovo({ ...novo, orgao: e.target.value })} />
          </div>
          <div className="w-20">
            <Label htmlFor={`${uid}-novo-uf`} className="text-xs">UF</Label>
            <Input id={`${uid}-novo-uf`} className="h-11" maxLength={2} value={novo.uf} onChange={(e) => setNovo({ ...novo, uf: e.target.value })} />
          </div>
          <Button className="h-11" onClick={addItem}>
            <Plus className="mr-1 h-4 w-4" /> Adicionar
          </Button>
        </div>
      )}

      <div>
        <h4 className="text-sm font-bold uppercase text-muted-foreground">Documentos comprobatórios</h4>
        <ul className="mt-2 space-y-1 text-sm">
          {(docs.data ?? []).map((d: any) => (
            <li key={d.id}>
              <AnexoVisualizador caminho={d.arquivo_url} nome={d.legenda} />
            </li>
          ))}
          {(docs.data ?? []).length === 0 && <li className="text-muted-foreground">Nenhum documento anexado.</li>}
        </ul>
        {editavel && (
          <EntradaArquivo
            className="mt-2"
            accept="image/*,application/pdf"
            multiple
            desabilitado={busy || enviando}
            rotuloArquivo={busy || enviando ? "Enviando…" : "Anexar documentos"}
            rotuloCamera="Fotografar documento"
            onArquivos={(f) => void enviarDocs(f)}
          />
        )}
      </div>

      {editavel && (
        <div className="space-y-2 border-t border-border pt-4">
          <Label htmlFor="obs-doc">Observações da conclusão</Label>
          <Textarea id="obs-doc" value={obs} onChange={(e) => setObs(e.target.value)} rows={3} />
          {conclusionError && (
            <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm font-semibold text-destructive">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
              <span>{conclusionError}</span>
            </div>
          )}
          <Button className="h-12 w-full sm:w-auto" disabled={busy} onClick={concluir}>
            {busy ? "Concluindo…" : "Concluir chamado de documentação"}
          </Button>
        </div>
      )}
    </Card>
  );
}
