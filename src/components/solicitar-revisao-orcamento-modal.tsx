import { useEffect, useId, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { AlertTriangle, Trash2 } from "lucide-react";
import { EntradaArquivo } from "@/components/entrada-arquivo";
import { comprimirImagem } from "@/lib/comprimir-imagem";
import { registrarAnexo } from "@/lib/comprovantes";
import { BUCKET } from "@/lib/storage-fotos";
import { useProfile } from "@/hooks/use-profile";
import { formatBRL } from "@/lib/format";

/** Motivos possíveis (enum motivo_revisao_orcamento). */
const MOTIVOS = [
  { valor: "MUDANCA_ESCOPO", rotulo: "Mudança de escopo" },
  { valor: "AVARIA_POSTERIOR", rotulo: "Avaria posterior" },
  { valor: "RENEGOCIACAO", rotulo: "Renegociação" },
  { valor: "DIVERGENCIA", rotulo: "Divergência" },
  { valor: "OUTRO", rotulo: "Outro" },
] as const;

const MAX_FOTOS = 30;

interface FotoLocal {
  key: string;
  file: File;
  preview: string;
}

/**
 * Solicitação de atualização (revisão) do orçamento vigente do veículo.
 * A versão anterior segue vigente até a Manutenção concluir a revisão.
 */
export function SolicitarRevisaoOrcamentoModal({
  open,
  onOpenChange,
  veiculoId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  veiculoId: string;
  onDone?: () => void;
}) {
  const { data: profile } = useProfile();
  const idMotivo = useId();
  const idDescricao = useId();
  const [motivo, setMotivo] = useState<string>("");
  const [descricao, setDescricao] = useState("");
  const [itens, setItens] = useState<string[]>([]);
  const [fotos, setFotos] = useState<FotoLocal[]>([]);
  const [confirmado, setConfirmado] = useState(false);
  const [busy, setBusy] = useState(false);

  const podeConfirmarContrato =
    profile?.perfil === "gerente_comercial" || profile?.perfil === "administrador";

  const vigente = useQuery({
    enabled: open,
    queryKey: ["veiculo", veiculoId, "orcamento-vigente-itens"],
    queryFn: async () => {
      const { data: orc } = await (supabase as any)
        .from("orcamentos")
        .select("id,versao,valor_total,status,situacao_versao")
        .eq("veiculo_id", veiculoId)
        .eq("situacao_versao", "VIGENTE")
        .eq("status", "CONCLUIDO")
        .order("versao", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!orc) return null;
      const { data: its } = await supabase
        .from("orcamento_itens")
        .select("id,tipo_servico,classificacao_custo,valor,observacao")
        .eq("orcamento_id", orc.id)
        .order("created_at");
      return { orcamento: orc as any, itens: (its ?? []) as any[] };
    },
  });

  const contratoConcluido = useQuery({
    enabled: open,
    queryKey: ["veiculo", veiculoId, "contrato-concluido"],
    queryFn: async () => {
      const { data } = await supabase
        .from("chamados")
        .select("id")
        .eq("veiculo_id", veiculoId)
        .eq("tipo", "CONTRATO")
        .eq("status", "CONCLUIDO")
        .limit(1);
      return (data?.length ?? 0) > 0;
    },
  });

  useEffect(() => {
    if (open) return;
    fotos.forEach((f) => URL.revokeObjectURL(f.preview));
    setMotivo("");
    setDescricao("");
    setItens([]);
    setFotos([]);
    setConfirmado(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function addFiles(files: FileList | File[]) {
    const imagens = Array.from(files).filter((f) => f.type.startsWith("image/"));
    setFotos((prev) => {
      const espaco = MAX_FOTOS - prev.length;
      if (espaco <= 0) {
        toast.error(`Máximo de ${MAX_FOTOS} fotos`);
        return prev;
      }
      return [
        ...prev,
        ...imagens.slice(0, espaco).map((file) => ({
          key: crypto.randomUUID(),
          file,
          preview: URL.createObjectURL(file),
        })),
      ];
    });
  }

  const exigeConfirmacao = contratoConcluido.data === true;
  const podeEnviar =
    !!motivo &&
    descricao.trim().length > 0 &&
    !busy &&
    (!exigeConfirmacao || (confirmado && podeConfirmarContrato));

  const totalVigente = useMemo(() => vigente.data?.orcamento?.valor_total ?? 0, [vigente.data]);

  async function enviar() {
    if (!motivo) return toast.error("Selecione o motivo da revisão.");
    if (!descricao.trim()) return toast.error("Descreva o motivo da revisão.");
    setBusy(true);
    try {
      const { data: chamadoId, error } = await (supabase as any).rpc("solicitar_revisao_orcamento", {
        p_veiculo: veiculoId,
        p_motivo: motivo,
        p_descricao: descricao.trim(),
        p_itens: itens.length ? itens : null,
        p_confirmar_contrato: exigeConfirmacao ? confirmado : false,
      });
      if (error) throw error;

      // Fotos complementares — mesmo caminho de anexo da solicitação de orçamento.
      const uid = profile?.id;
      if (fotos.length && uid && chamadoId) {
        for (const foto of fotos) {
          const blob = await comprimirImagem(foto.file);
          const path = `${uid}/chamados/${chamadoId}/${crypto.randomUUID()}.jpg`;
          const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, blob, {
            contentType: "image/jpeg",
            upsert: false,
          });
          if (upErr) throw new Error(`Falha no upload: ${upErr.message}`);
          await registrarAnexo({
            chamadoId: chamadoId as string,
            path,
            file: foto.file,
            userId: uid,
            origem: "FOTO_ORCAMENTO",
          });
        }
      }

      toast.success("Revisão de orçamento solicitada à Manutenção.");
      onOpenChange(false);
      onDone?.();
    } catch (e: any) {
      toast.error(e?.message ?? "Não foi possível solicitar a revisão.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Solicitar atualização de orçamento</DialogTitle>
          <DialogDescription>
            Abre um chamado de revisão para a Manutenção. O custo vigente do veículo continua sendo o
            da versão atual até a revisão ser concluída.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {vigente.isLoading ? (
            <p className="text-sm text-muted-foreground">Carregando orçamento vigente…</p>
          ) : !vigente.data ? (
            <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--status-aguardando))]" />
              <span>Este veículo não tem orçamento concluído para revisar.</span>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Versão vigente: <strong>v{vigente.data.orcamento.versao}</strong> ·{" "}
              {formatBRL(totalVigente)}
            </p>
          )}

          <div className="space-y-1.5">
            <Label htmlFor={idMotivo}>Motivo *</Label>
            <Select value={motivo} onValueChange={setMotivo}>
              <SelectTrigger id={idMotivo}>
                <SelectValue placeholder="Selecione o motivo" />
              </SelectTrigger>
              <SelectContent>
                {MOTIVOS.map((m) => (
                  <SelectItem key={m.valor} value={m.valor}>
                    {m.rotulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={idDescricao}>Descrição do motivo *</Label>
            <Textarea
              id={idDescricao}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              rows={3}
              placeholder="Explique o que mudou e o que a Manutenção precisa revisar."
            />
            <p className="text-xs text-muted-foreground">
              Obrigatória — mesmo quando o motivo vem da lista.
            </p>
          </div>

          {(vigente.data?.itens.length ?? 0) > 0 && (
            <div className="space-y-2">
              <span className="block text-sm font-medium">Itens a revisar (opcional)</span>
              <p className="text-xs text-muted-foreground">
                Indicação para orientar a Manutenção. Ela não fica limitada a estes itens.
              </p>
              <ul className="divide-y divide-border rounded-lg border border-border">
                {vigente.data!.itens.map((i: any) => (
                  <li key={i.id} className="flex items-center gap-3 px-3 py-2">
                    <Checkbox
                      id={`item-${i.id}`}
                      checked={itens.includes(i.id)}
                      onCheckedChange={(c) =>
                        setItens((prev) =>
                          c ? [...prev, i.id] : prev.filter((x) => x !== i.id),
                        )
                      }
                    />
                    <Label htmlFor={`item-${i.id}`} className="flex-1 cursor-pointer font-normal">
                      {i.tipo_servico}
                      {i.observacao ? ` · ${i.observacao}` : ""}
                    </Label>
                    <span className="text-sm tabular-nums">{formatBRL(i.valor)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="space-y-2">
            <span className="block text-sm font-medium">Fotos complementares (opcional)</span>
            <div className="flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border bg-muted/30 px-4 py-3 text-center">
              <span className="text-xs font-medium text-muted-foreground">
                {fotos.length} de {MAX_FOTOS}
              </span>
              <EntradaArquivo
                accept="image/*"
                multiple
                desabilitado={busy}
                rotuloArquivo="Escolher arquivo"
                rotuloCamera="Tirar foto"
                onArquivos={addFiles}
              />
            </div>
            {fotos.length > 0 && (
              <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {fotos.map((f, i) => (
                  <li key={f.key} className="rounded-lg border border-border p-2">
                    <img src={f.preview} alt="" className="aspect-square w-full rounded-md object-cover" />
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-2 w-full"
                      disabled={busy}
                      onClick={() =>
                        setFotos((prev) => {
                          URL.revokeObjectURL(f.preview);
                          return prev.filter((x) => x.key !== f.key);
                        })
                      }
                    >
                      <Trash2 className="mr-1 h-4 w-4" aria-hidden="true" />
                      Remover
                      <span className="sr-only"> foto {i + 1}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {exigeConfirmacao && (
            <div className="space-y-2 rounded-lg border border-[hsl(var(--status-aguardando))] bg-[hsl(var(--status-aguardando))]/10 p-3">
              <div className="flex items-start gap-2 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--status-aguardando))]" />
                <span>
                  O contrato deste veículo já está concluído. A revisão altera o <strong>custo</strong>,
                  não o <strong>preço contratado</strong> com o cliente.
                </span>
              </div>
              {podeConfirmarContrato ? (
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="confirma-contrato"
                    checked={confirmado}
                    onCheckedChange={(c) => setConfirmado(c === true)}
                  />
                  <Label htmlFor="confirma-contrato" className="cursor-pointer font-normal">
                    Confirmo a revisão mesmo com o contrato concluído.
                  </Label>
                </div>
              ) : (
                <p className="text-sm font-semibold">
                  Somente o Gerente Comercial ou o Administrador podem confirmar esta revisão.
                </p>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancelar
          </Button>
          <Button onClick={enviar} disabled={!podeEnviar || !vigente.data}>
            {busy ? "Enviando…" : "Solicitar revisão"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
