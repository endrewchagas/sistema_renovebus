import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import { comprimirImagem } from "@/lib/comprimir-imagem";
import { AlertTriangle, Trash2 } from "lucide-react";
import { EntradaArquivo } from "@/components/entrada-arquivo";
import { useProfile } from "@/hooks/use-profile";
import { cn } from "@/lib/utils";

interface Veiculo { id: string; prefixo_frota: string | null; prefixo: string | null; placa: string | null; modelo: string | null }

interface FotoLocal {
  key: string;
  file: File;
  preview: string;
  legenda: string;
}

/**
 * Evidência fotográfica é individual por veículo: cada unidade tem estado
 * de conservação próprio, ainda que de mesma marca, modelo e frota.
 * Não implementar cópia de fotos entre veículos.
 */
interface EstadoVeiculo {
  fotos: FotoLocal[];
  /** Sobrescreve a data geral quando preenchida. */
  dataFotos: string | null;
}

const MAX_FOTOS = 30;

function formatarPeso(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

function rotulo(v: Veiculo) {
  return `${v.prefixo_frota || v.prefixo || "—"} · ${v.placa || "s/placa"}`;
}

export function SolicitarOrcamentoModal({
  open,
  onOpenChange,
  veiculos,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  veiculos: Veiculo[];
  onDone: () => void;
}) {
  const { data: profile } = useProfile();
  const [observacoes, setObservacoes] = useState("");
  const [prazo, setPrazo] = useState("");
  const [dataFotos, setDataFotos] = useState(() => new Date().toISOString().slice(0, 10));
  // Evidência fotográfica é individual por veículo: cada unidade tem estado
  // de conservação próprio, ainda que de mesma marca, modelo e frota.
  // Não implementar cópia de fotos entre veículos.
  const [porVeiculo, setPorVeiculo] = useState<Record<string, EstadoVeiculo>>({});
  const [abaAtiva, setAbaAtiva] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progresso, setProgresso] = useState<{ etapa: "comprimindo" | "enviando"; atual: number; total: number } | null>(null);
  const [ampliada, setAmpliada] = useState<FotoLocal | null>(null);
  const [concluidos, setConcluidos] = useState<string[]>([]);

  const multiplos = veiculos.length > 1;
  const veiculoAtivo = useMemo(
    () => veiculos.find((v) => v.id === abaAtiva) ?? veiculos[0] ?? null,
    [veiculos, abaAtiva],
  );

  // Mantém a aba ativa válida conforme a seleção de veículos muda.
  useEffect(() => {
    if (!open) return;
    if (veiculos.length === 0) return;
    if (!abaAtiva || !veiculos.some((v) => v.id === abaAtiva)) setAbaAtiva(veiculos[0].id);
  }, [open, veiculos, abaAtiva]);

  function estadoDe(id: string): EstadoVeiculo {
    return porVeiculo[id] ?? { fotos: [], dataFotos: null };
  }

  function addFiles(veiculoId: string, files: FileList | File[] | null) {
    if (!files) return;
    const imagens = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (imagens.length === 0) return;
    setPorVeiculo((prev) => {
      const atual = prev[veiculoId] ?? { fotos: [], dataFotos: null };
      const espaco = MAX_FOTOS - atual.fotos.length;
      if (espaco <= 0) {
        toast.error(`Máximo de ${MAX_FOTOS} fotos por veículo`);
        return prev;
      }
      if (imagens.length > espaco) toast.error(`Máximo de ${MAX_FOTOS} fotos por veículo`);
      const novas: FotoLocal[] = imagens.slice(0, espaco).map((f) => ({
        key: crypto.randomUUID(),
        file: f,
        preview: URL.createObjectURL(f),
        legenda: "",
      }));
      return { ...prev, [veiculoId]: { ...atual, fotos: [...atual.fotos, ...novas] } };
    });
  }

  function updateFoto(veiculoId: string, key: string, patch: Partial<FotoLocal>) {
    setPorVeiculo((prev) => {
      const atual = prev[veiculoId];
      if (!atual) return prev;
      return {
        ...prev,
        [veiculoId]: { ...atual, fotos: atual.fotos.map((f) => (f.key === key ? { ...f, ...patch } : f)) },
      };
    });
  }

  function removeFoto(veiculoId: string, key: string) {
    setPorVeiculo((prev) => {
      const atual = prev[veiculoId];
      if (!atual) return prev;
      const alvo = atual.fotos.find((f) => f.key === key);
      if (alvo) URL.revokeObjectURL(alvo.preview);
      return { ...prev, [veiculoId]: { ...atual, fotos: atual.fotos.filter((f) => f.key !== key) } };
    });
  }

  function revogarTudo(estado: Record<string, EstadoVeiculo>) {
    Object.values(estado).forEach((e) => e.fotos.forEach((f) => URL.revokeObjectURL(f.preview)));
  }

  function limpar() {
    setPorVeiculo((prev) => {
      revogarTudo(prev);
      return {};
    });
    setObservacoes("");
    setPrazo("");
    setAmpliada(null);
    setProgresso(null);
    setConcluidos([]);
  }

  function fechar(v: boolean) {
    if (!v) limpar();
    onOpenChange(v);
  }

  // Colar imagem da área de transferência enquanto o modal está aberto.
  useEffect(() => {
    if (!open) return;
    function onPaste(e: ClipboardEvent) {
      const itens = Array.from(e.clipboardData?.files ?? []);
      if (itens.length && veiculoAtivo) {
        e.preventDefault();
        addFiles(veiculoAtivo.id, itens);
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, veiculoAtivo]);

  // Revoga previews se o componente sair de cena.
  useEffect(() => {
    return () => setPorVeiculo((prev) => {
      revogarTudo(prev);
      return {};
    });
  }, []);

  const pendentes = veiculos.filter((v) => estadoDe(v.id).fotos.length === 0 && !concluidos.includes(v.id));
  const totalFotos = veiculos.reduce((s, v) => s + estadoDe(v.id).fotos.length, 0);

  async function submit() {
    if (!profile) return;
    if (veiculos.length === 0) return toast.error("Nenhum veículo selecionado.");
    const faltando = veiculos.filter((v) => !concluidos.includes(v.id) && estadoDe(v.id).fotos.length === 0);
    if (faltando.length > 0) {
      return toast.error(`Anexe ao menos uma foto para: ${faltando.map(rotulo).join(", ")}.`);
    }

    setBusy(true);
    const sucessos: string[] = [];
    const falhas: string[] = [];
    const pendentesEnvio = veiculos.filter((v) => !concluidos.includes(v.id));
    const totalEnvios = pendentesEnvio.reduce((s, v) => s + estadoDe(v.id).fotos.length, 0);
    let enviados = 0;

    try {
      for (const v of pendentesEnvio) {
        const tentativaUpload = crypto.randomUUID();
        const estado = estadoDe(v.id);
        const capturaISO = new Date((estado.dataFotos || dataFotos) + "T00:00:00").toISOString();
        const anexos: { url: string; legenda: string; data_captura: string }[] = [];

        try {
          for (const foto of estado.fotos) {
            setProgresso({ etapa: "comprimindo", atual: enviados + 1, total: totalEnvios });
            await new Promise((r) => setTimeout(r, 0));
            const blob = await comprimirImagem(foto.file);

            setProgresso({ etapa: "enviando", atual: enviados + 1, total: totalEnvios });
            const path = `${profile.id}/chamados/${v.id}/${tentativaUpload}/${crypto.randomUUID()}.jpg`;
            const { error: upErr } = await supabase.storage.from("laudo-fotos").upload(path, blob, {
              contentType: "image/jpeg",
              upsert: false,
            });
            if (upErr) throw new Error(`Falha no upload: ${upErr.message}`);
            anexos.push({ url: path, legenda: foto.legenda, data_captura: capturaISO });
            enviados++;
          }

          const { error } = await supabase.rpc("solicitar_orcamento" as any, {
            p_veiculo: v.id,
            p_observacoes: observacoes || null,
            p_prazo_desejado: prazo || null,
            p_fotos: anexos as any,
          });
          if (error) throw new Error(error.message);
          sucessos.push(v.id);
        } catch (e: any) {
          falhas.push(`${rotulo(v)}: ${e?.message ?? "erro inesperado"}`);
        }
      }
    } finally {
      setBusy(false);
      setProgresso(null);
    }

    // Veículos já concluídos não são reenviados.
    if (sucessos.length > 0) setConcluidos((p) => [...p, ...sucessos]);

    if (sucessos.length > 0) {
      const nomes = veiculos.filter((v) => sucessos.includes(v.id)).map(rotulo).join(", ");
      toast.success(`Orçamento solicitado para: ${nomes}.`);
    }
    if (falhas.length > 0) {
      toast.error(`Falha em: ${falhas.join(" | ")}`);
    }

    if (sucessos.length > 0) onDone();
    if (falhas.length === 0 && sucessos.length > 0) {
      limpar();
      onOpenChange(false);
    }
  }

  const estadoAtivo = veiculoAtivo ? estadoDe(veiculoAtivo.id) : { fotos: [], dataFotos: null };
  const pesoTotal = estadoAtivo.fotos.reduce((s, f) => s + f.file.size, 0);
  const restantes = veiculos.length - concluidos.length;
  const rotuloBotao = progresso
    ? progresso.etapa === "comprimindo"
      ? `Comprimindo ${progresso.atual} de ${progresso.total}…`
      : `Enviando ${progresso.atual} de ${progresso.total}…`
    : `Solicitar orçamento (${restantes})`;

  return (
    <Dialog open={open} onOpenChange={fechar}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto overflow-x-hidden sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Solicitar orçamento à manutenção</DialogTitle>
          <DialogDescription>
            Anexe as fotos das avarias de cada veículo selecionado e envie a solicitação para a
            equipe de manutenção avaliar os serviços necessários.
          </DialogDescription>
        </DialogHeader>

        <div className="min-w-0 space-y-4">
          <div className="min-w-0 rounded-lg border border-border bg-muted/40 p-3 text-sm">
            <div className="mb-1 font-semibold">Veículos selecionados ({veiculos.length})</div>
            <ul className="space-y-0.5 text-xs text-muted-foreground">
              {veiculos.map((v) => (
                <li key={v.id} className="tabular truncate">
                  {v.prefixo_frota || v.prefixo || "—"} · {v.placa || "s/placa"} · {v.modelo || "—"}
                  {concluidos.includes(v.id) ? " · solicitado" : ""}
                </li>
              ))}
            </ul>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <Label htmlFor="prazo">Prazo desejado</Label>
              <Input id="prazo" type="date" className="w-full" value={prazo} onChange={(e) => setPrazo(e.target.value)} />
            </div>
            <div className="min-w-0">
              <Label htmlFor="data-fotos">Data das fotos {multiplos ? "(padrão)" : ""}</Label>
              <Input
                id="data-fotos"
                type="date"
                className="w-full"
                value={dataFotos}
                onChange={(e) => setDataFotos(e.target.value)}
              />
            </div>
            <div className="min-w-0 sm:col-span-2">
              <Label htmlFor="obs">Observações</Label>
              <Textarea
                id="obs"
                className="min-h-24"
                placeholder="Descreva o escopo, avarias observadas, urgência…"
                value={observacoes}
                onChange={(e) => setObservacoes(e.target.value)}
              />
            </div>
          </div>

          {multiplos && (
            <div className="min-w-0 space-y-2">
              <p className="text-xs text-muted-foreground">
                As fotos são individuais por veículo — cada unidade tem estado de conservação próprio.
              </p>
              <div className="flex flex-wrap gap-2" role="tablist">
                {veiculos.map((v) => {
                  const qtd = estadoDe(v.id).fotos.length;
                  const ativo = veiculoAtivo?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      role="tab"
                      aria-selected={ativo}
                      onClick={() => setAbaAtiva(v.id)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold",
                        ativo
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-foreground hover:bg-muted",
                      )}
                    >
                      {qtd === 0 && !concluidos.includes(v.id) && (
                        <AlertTriangle className="h-3.5 w-3.5 text-destructive" aria-hidden />
                      )}
                      <span className="tabular">{rotulo(v)}</span>
                      <span className={cn("opacity-80")}>— {qtd} foto{qtd === 1 ? "" : "s"}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {veiculoAtivo && (
            <div className="min-w-0 space-y-2">
              <div className="flex min-w-0 items-center justify-between gap-2">
                <span className="block text-sm font-medium">
                  Fotos das avarias{multiplos ? ` — ${rotulo(veiculoAtivo)}` : ""}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {estadoAtivo.fotos.length} de {MAX_FOTOS}
                  {estadoAtivo.fotos.length > 0 ? ` · ${formatarPeso(pesoTotal)}` : ""}
                </span>
              </div>
              <p className="text-xs text-muted-foreground">
                A Manutenção orça com base nas fotos enviadas pelo Comercial. Anexe ao menos uma foto
                {multiplos ? " para cada veículo." : "."}
              </p>

              {multiplos && (
                <div className="max-w-xs">
                  <Label htmlFor="data-fotos-veiculo" className="text-xs">
                    Data das fotos deste veículo
                  </Label>
                  <Input
                    id="data-fotos-veiculo"
                    type="date"
                    className="w-full"
                    value={estadoAtivo.dataFotos ?? dataFotos}
                    onChange={(e) =>
                      setPorVeiculo((prev) => ({
                        ...prev,
                        [veiculoAtivo.id]: {
                          fotos: prev[veiculoAtivo.id]?.fotos ?? [],
                          dataFotos: e.target.value || null,
                        },
                      }))
                    }
                  />
                </div>
              )}

              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  addFiles(veiculoAtivo.id, e.dataTransfer.files);
                }}
                className="flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border-border bg-muted/30 px-4 py-3 text-center text-sm font-semibold text-foreground"
              >
                <span className="text-xs font-medium text-muted-foreground">
                  Arraste, cole ou use os botões abaixo
                </span>
                <EntradaArquivo
                  accept="image/*"
                  multiple
                  desabilitado={busy}
                  rotuloArquivo="Escolher arquivo"
                  rotuloCamera="Tirar foto"
                  onArquivos={(f) => addFiles(veiculoAtivo.id, f)}
                />
              </div>

              {estadoAtivo.fotos.length > 0 && (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {estadoAtivo.fotos.map((f, i) => (
                    <li key={f.key} className="min-w-0 rounded-lg border border-border p-2">
                      <div className="relative">
                        <button
                          type="button"
                          className="block w-full"
                          onClick={() => setAmpliada(f)}
                          aria-label={`Ampliar foto ${i + 1}`}
                        >
                          <img src={f.preview} alt="" className="aspect-square w-full rounded-md object-cover" />
                        </button>
                        <Button
                          variant="outline"
                          size="icon"
                          className="absolute right-1 top-1 h-7 w-7 bg-background"
                          onClick={() => removeFoto(veiculoAtivo.id, f.key)}
                          aria-label="Remover foto"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                        <span className="absolute bottom-1 left-1 rounded bg-background/90 px-1.5 text-[10px] font-bold">
                          {i + 1}
                        </span>
                      </div>
                      <Input
                        className="mt-2 h-9 text-xs"
                        placeholder="Legenda"
                        value={f.legenda}
                        onChange={(e) => updateFoto(veiculoAtivo.id, f.key, { legenda: e.target.value })}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {pendentes.length > 0 && multiplos && (
            <p className="text-xs font-semibold text-destructive">
              Sem foto: {pendentes.map(rotulo).join(", ")}.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => fechar(false)} disabled={busy}>
            Cancelar
          </Button>
          <Button
            onClick={submit}
            disabled={busy || veiculos.length === 0 || pendentes.length > 0 || totalFotos === 0}
          >
            {busy ? rotuloBotao : `Solicitar orçamento (${restantes})`}
          </Button>
        </DialogFooter>

        <Dialog open={!!ampliada} onOpenChange={(v) => !v && setAmpliada(null)}>
          <DialogContent className="max-w-4xl">
            <DialogHeader>
              <DialogTitle className="truncate">{ampliada?.legenda || "Foto da avaria"}</DialogTitle>
              <DialogDescription>
                Visualização ampliada da foto antes do envio à manutenção.
              </DialogDescription>
            </DialogHeader>
            {ampliada && (
              <img src={ampliada.preview} alt="" className="max-h-[80dvh] w-full rounded-md object-contain" />
            )}
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
