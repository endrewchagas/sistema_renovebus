import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText, Download, ExternalLink, AlertTriangle, Loader2 } from "lucide-react";
import { signFotos, toStoragePath } from "@/lib/storage-fotos";

const IMG_EXT = ["jpg", "jpeg", "png", "webp", "gif", "avif", "heic"];

function extensao(caminho: string) {
  return (caminho.split("?")[0].split(".").pop() ?? "").toLowerCase();
}

function nomeArquivo(caminho: string, nome?: string | null) {
  if (nome) return nome;
  return decodeURIComponent(caminho.split("?")[0].split("/").pop() ?? "arquivo");
}

/**
 * Exibição padrão de um anexo guardado no bucket privado.
 * Miniatura para imagem, ícone para PDF/outros, abertura e download por URL assinada.
 */
export function AnexoVisualizador({
  caminho,
  nome,
  legenda,
  className = "",
}: {
  caminho: string | null | undefined;
  nome?: string | null;
  legenda?: string | null;
  className?: string;
}) {
  const [baixando, setBaixando] = useState(false);
  const path = caminho ? toStoragePath(caminho) : null;
  const ext = path ? extensao(path) : "";
  const ehImagem = IMG_EXT.includes(ext);
  const rotulo = path ? nomeArquivo(path, nome) : "";

  const assinado = useQuery({
    queryKey: ["anexo-url", path],
    enabled: !!path,
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      const mapa = await signFotos([path as string], 3600);
      return mapa[path as string] ?? null;
    },
  });

  if (!path) {
    return <span className="text-xs text-muted-foreground">Sem anexo</span>;
  }

  if (assinado.isLoading) {
    return (
      <span className={`inline-flex items-center gap-2 text-xs text-muted-foreground ${className}`}>
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Carregando anexo…
      </span>
    );
  }

  const url = assinado.data;
  if (!url) {
    return (
      <span className={`inline-flex items-center gap-2 text-xs font-semibold text-destructive ${className}`}>
        <AlertTriangle className="h-4 w-4" aria-hidden /> Arquivo não encontrado no armazenamento
      </span>
    );
  }

  async function baixar() {
    setBaixando(true);
    try {
      const resposta = await fetch(url as string);
      if (!resposta.ok) throw new Error("Não foi possível baixar o arquivo.");
      const blob = await resposta.blob();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = rotulo;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao baixar o anexo.");
    } finally {
      setBaixando(false);
    }
  }

  return (
    <div className={`inline-flex items-center gap-2 ${className}`}>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-2 rounded-md border border-border p-1 text-left"
        title={rotulo}
      >
        {ehImagem ? (
          <img
            src={url}
            alt={legenda ?? rotulo}
            className="h-[60px] w-[80px] rounded object-cover"
            loading="lazy"
          />
        ) : (
          <span className="inline-flex h-[60px] w-[80px] flex-col items-center justify-center rounded bg-muted text-[11px] font-bold uppercase text-muted-foreground">
            <FileText className="h-5 w-5" aria-hidden />
            {ext || "arquivo"}
          </span>
        )}
        <span className="max-w-[180px] truncate text-xs font-semibold">
          {legenda ?? rotulo}
          <ExternalLink className="ml-1 inline h-3 w-3" aria-hidden />
        </span>
      </a>
      <button
        type="button"
        onClick={baixar}
        disabled={baixando}
        aria-label={`Baixar ${rotulo}`}
        className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-input"
      >
        {baixando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}
      </button>
    </div>
  );
}
