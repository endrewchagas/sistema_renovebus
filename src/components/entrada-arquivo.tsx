import { useRef } from "react";
import { Camera, Paperclip } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useCameraDisponivel } from "@/hooks/use-camera-disponivel";
import { cn } from "@/lib/utils";

export interface EntradaArquivoProps {
  onArquivos: (files: FileList | File[]) => void;
  accept?: string;
  multiple?: boolean;
  rotuloArquivo?: string;
  rotuloCamera?: string;
  desabilitado?: boolean;
  permitirCamera?: boolean;
  className?: string;
  /** Tamanho do botão, coerente com o restante do sistema. */
  size?: "sm" | "default" | "lg";
  variant?: "outline" | "default" | "secondary" | "ghost";
}

/**
 * Entrada de arquivo com dois caminhos: câmera (celular/tablet) e seleção de arquivo.
 * Usa inputs separados — alternar o atributo capture no mesmo input não é confiável.
 */
export function EntradaArquivo({
  onArquivos,
  accept = "image/*",
  multiple = false,
  rotuloArquivo = "Escolher arquivo",
  rotuloCamera = "Tirar foto",
  desabilitado = false,
  permitirCamera = true,
  className,
  size = "default",
  variant = "outline",
}: EntradaArquivoProps) {
  const refArquivo = useRef<HTMLInputElement>(null);
  const refCamera = useRef<HTMLInputElement>(null);
  const camera = useCameraDisponivel();
  const mostrarCamera = permitirCamera && camera && (accept === undefined || accept.includes("image/"));

  return (
    <div className={cn("flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center", className)}>
      {mostrarCamera && (
        <>
          <Button
            type="button"
            variant={variant}
            size={size}
            className="w-full gap-2 sm:w-auto"
            disabled={desabilitado}
            onClick={() => refCamera.current?.click()}
          >
            <Camera className="h-4 w-4" aria-hidden /> {rotuloCamera}
          </Button>
          <input
            ref={refCamera}
            type="file"
            accept="image/*"
            capture="environment"
            multiple={multiple}
            className="hidden"
            onChange={(e) => {
              const files = e.target.files;
              if (files && files.length) onArquivos(files);
              e.target.value = "";
            }}
          />
        </>
      )}

      <Button
        type="button"
        variant={variant}
        size={size}
        className="w-full gap-2 sm:w-auto"
        disabled={desabilitado}
        onClick={() => refArquivo.current?.click()}
      >
        <Paperclip className="h-4 w-4" aria-hidden /> {rotuloArquivo}
      </Button>
      <input
        ref={refArquivo}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          if (files && files.length) onArquivos(files);
          e.target.value = "";
        }}
      />
    </div>
  );
}
