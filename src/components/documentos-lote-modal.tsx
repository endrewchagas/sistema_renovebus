import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, Upload, X, CheckCircle2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import {
  enviarDocumentoVeiculo,
  identificarVeiculo,
  rotuloVeiculo,
  type VeiculoIdentificacao,
} from "@/lib/documento-veiculo";

interface ItemLote {
  id: string;
  file: File;
  veiculoId: string | null;
  enviado: boolean;
}

/**
 * Anexo em lote do documento do veículo.
 * Cada arquivo é associado a um veículo — automaticamente pelo nome do arquivo
 * (placa ou prefixo de frota) e ajustável manualmente antes do envio.
 */
export function DocumentosLoteModal({
  open,
  onOpenChange,
  veiculos,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  veiculos: VeiculoIdentificacao[];
}) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [itens, setItens] = useState<ItemLote[]>([]);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    if (!open) {
      setItens([]);
      setEnviando(false);
    }
  }, [open]);

  function adicionar(arquivos: FileList | null) {
    if (!arquivos) return;
    const novos = Array.from(arquivos).map((file) => ({
      id: crypto.randomUUID(),
      file,
      veiculoId: identificarVeiculo(file.name, veiculos),
      enviado: false,
    }));
    setItens((p) => [...p, ...novos]);
    if (inputRef.current) inputRef.current.value = "";
  }

  const pendentesDeVinculo = itens.filter((i) => !i.enviado && !i.veiculoId).length;
  const prontos = itens.filter((i) => !i.enviado && i.veiculoId).length;

  const semDocumento = useMemo(
    () => veiculos.filter((v) => !itens.some((i) => i.veiculoId === v.id)),
    [veiculos, itens],
  );

  async function enviar() {
    const lista = itens.filter((i) => !i.enviado && i.veiculoId);
    if (lista.length === 0) return;
    setEnviando(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const userId = auth.user?.id;
      if (!userId) throw new Error("Sessão expirada. Entre novamente.");

      let ok = 0;
      const falhas: string[] = [];
      for (const item of lista) {
        try {
          await enviarDocumentoVeiculo({
            veiculoId: item.veiculoId as string,
            file: item.file,
            userId,
          });
          ok += 1;
          setItens((p) => p.map((i) => (i.id === item.id ? { ...i, enviado: true } : i)));
        } catch (e) {
          falhas.push(`${item.file.name}: ${e instanceof Error ? e.message : "erro"}`);
        }
      }

      await qc.invalidateQueries({ queryKey: ["veiculo"] });
      await qc.invalidateQueries({ queryKey: ["veiculos"] });

      if (ok > 0) toast.success(`${ok} documento(s) anexado(s).`);
      if (falhas.length > 0) toast.error(falhas.join(" · "));
      if (falhas.length === 0 && pendentesDeVinculo === 0) onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao enviar os documentos.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Anexar documentos em lote</DialogTitle>
          <DialogDescription>
            Selecione vários arquivos de uma vez. Quando o nome do arquivo contém a placa ou o
            prefixo de frota, o veículo é identificado automaticamente.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              adicionar(e.dataTransfer.files);
            }}
            className="rounded-lg border border-dashed border-border p-4 text-center"
          >
            <p className="text-sm text-muted-foreground">
              Arraste os arquivos aqui ou escolha no computador.
            </p>
            <Button
              type="button"
              variant="outline"
              className="mt-2 gap-2"
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="h-4 w-4" aria-hidden />
              Escolher arquivos
            </Button>
            <input
              ref={inputRef}
              type="file"
              accept="image/*,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => adicionar(e.target.files)}
            />
          </div>

          {itens.length > 0 && (
            <ul className="max-h-72 space-y-2 overflow-y-auto">
              {itens.map((i) => (
                <li
                  key={i.id}
                  className="flex flex-wrap items-center gap-2 rounded-md border border-border p-2"
                >
                  <span className="min-w-0 flex-1 truncate text-sm font-medium" title={i.file.name}>
                    {i.file.name}
                  </span>
                  {i.enviado ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                      <CheckCircle2 className="h-4 w-4" aria-hidden /> Enviado
                    </span>
                  ) : (
                    <>
                      <Select
                        value={i.veiculoId ?? ""}
                        onValueChange={(v) =>
                          setItens((p) => p.map((x) => (x.id === i.id ? { ...x, veiculoId: v } : x)))
                        }
                      >
                        <SelectTrigger className="w-full sm:w-[240px]">
                          <SelectValue placeholder="Escolher veículo" />
                        </SelectTrigger>
                        <SelectContent>
                          {veiculos.map((v) => (
                            <SelectItem key={v.id} value={v.id}>
                              {rotuloVeiculo(v)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Remover ${i.file.name}`}
                        onClick={() => setItens((p) => p.filter((x) => x.id !== i.id))}
                      >
                        <X className="h-4 w-4" aria-hidden />
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}

          {itens.length > 0 && semDocumento.length > 0 && (
            <p className="text-xs text-muted-foreground">
              Sem arquivo nesta remessa: {semDocumento.map(rotuloVeiculo).join(" · ")}
            </p>
          )}
          {pendentesDeVinculo > 0 && (
            <p className="text-xs font-semibold text-destructive">
              {pendentesDeVinculo} arquivo(s) sem veículo definido.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
          <Button type="button" onClick={() => void enviar()} disabled={enviando || prontos === 0}>
            {enviando && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
            Enviar {prontos > 0 ? `(${prontos})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
