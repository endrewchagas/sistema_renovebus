import { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, Maximize2, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatBRL, formatDate } from "@/lib/format";

export interface FotoView {
  id: string;
  url: string;
  legenda: string | null;
  data_captura: string | null;
}

export interface ResumoFoto {
  qtd: number;
  total: number;
  semReparo: boolean;
}

/**
 * Visualizador de fotos do orçamento: foto grande, faixa de miniaturas com selo
 * de serviços lançados, navegação por setas/teclado, zoom e rotação.
 */
export function OrcamentoVisualizadorFotos({
  fotos,
  indice,
  onIndice,
  resumo,
  zoom,
  rotacao,
  onZoom,
  onRotacao,
  onAmpliar,
}: {
  fotos: FotoView[];
  indice: number;
  onIndice: (i: number) => void;
  resumo: (fotoId: string) => ResumoFoto;
  zoom: number;
  rotacao: number;
  onZoom: (z: number) => void;
  onRotacao: (r: number) => void;
  onAmpliar: () => void;
}) {
  const faixaRef = useRef<HTMLUListElement>(null);
  const atual = fotos[indice];

  // Atalhos de teclado ficam na página do orçamento, para não duplicar o evento.



  // Carregamento adiantado da próxima foto da sequência.
  useEffect(() => {
    const prox = fotos[indice + 1];
    if (prox && typeof window !== "undefined") {
      const img = new window.Image();
      img.src = prox.url;
    }
  }, [indice, fotos]);

  useEffect(() => {
    const el = faixaRef.current?.querySelector<HTMLElement>(`[data-idx="${indice}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [indice]);

  if (fotos.length === 0) {
    return (
      <div className="grid h-full min-h-[240px] place-items-center rounded-lg border border-border p-6 text-center text-sm text-muted-foreground">
        Nenhuma foto anexada pelo Comercial neste chamado.
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <p className="min-w-0 truncate text-xs font-bold uppercase text-muted-foreground">
          Foto {indice + 1} de {fotos.length}
        </p>
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            className="h-10 w-10"
            aria-label="Reduzir zoom"
            onClick={() => onZoom(Math.max(1, Number((zoom - 0.25).toFixed(2))))}
          >
            <ZoomOut className="h-4 w-4" aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-10 w-10"
            aria-label="Aumentar zoom"
            onClick={() => onZoom(Math.min(4, Number((zoom + 0.25).toFixed(2))))}
          >
            <ZoomIn className="h-4 w-4" aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-10 w-10"
            aria-label="Girar 90 graus"
            onClick={() => onRotacao((rotacao + 90) % 360)}
          >
            <RotateCw className="h-4 w-4" aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-10 w-10"
            aria-label="Ampliar em tela cheia"
            onClick={onAmpliar}
          >
            <Maximize2 className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg bg-muted">
        <img
          key={atual.id}
          src={atual.url}
          alt={atual.legenda ?? "Foto do veículo"}
          className="h-full w-full object-contain transition-transform"
          style={{ transform: `scale(${zoom}) rotate(${rotacao}deg)` }}
        />
        <button
          type="button"
          aria-label="Foto anterior"
          disabled={indice === 0}
          onClick={() => onIndice(indice - 1)}
          className="absolute left-2 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-border bg-background/85 disabled:opacity-40"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden />
        </button>
        <button
          type="button"
          aria-label="Próxima foto"
          disabled={indice >= fotos.length - 1}
          onClick={() => onIndice(indice + 1)}
          className="absolute right-2 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-border bg-background/85 disabled:opacity-40"
        >
          <ChevronRight className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div className="min-w-0">
        <p className="truncate text-sm font-bold">{atual.legenda ?? "Sem legenda"}</p>
        <p className="text-xs text-muted-foreground">Captura: {formatDate(atual.data_captura)}</p>
      </div>

      <ul ref={faixaRef} className="flex shrink-0 gap-2 overflow-x-auto pb-1">
        {fotos.map((f, i) => {
          const r = resumo(f.id);
          return (
            <li key={f.id} data-idx={i} className="shrink-0">
              <button
                type="button"
                onClick={() => onIndice(i)}
                aria-label={`Selecionar foto ${i + 1}`}
                aria-current={i === indice}
                className={cn(
                  "relative block overflow-hidden rounded border-2",
                  i === indice ? "border-primary" : "border-border opacity-70",
                )}
              >
                <img src={f.url} alt="" className="h-[72px] w-[96px] object-cover" loading="lazy" />
                <span className="absolute left-0 top-0 bg-foreground/80 px-1 text-[10px] font-bold leading-tight text-background">
                  {i + 1}
                </span>
                {r.qtd > 0 && (
                  <span className="absolute inset-x-0 bottom-0 bg-primary px-1 text-[9px] font-bold leading-tight text-primary-foreground">
                    {r.qtd} · {formatBRL(r.total)}
                  </span>
                )}
                {r.qtd === 0 && r.semReparo && (
                  <span className="absolute inset-x-0 bottom-0 bg-secondary px-1 text-[9px] font-bold leading-tight text-secondary-foreground">
                    Sem reparo
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

    </div>
  );
}
