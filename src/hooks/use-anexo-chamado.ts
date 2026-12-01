import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { comprimirImagem } from "@/lib/comprimir-imagem";
import { uploadComprovante, type OrigemAnexo } from "@/lib/comprovantes";
import { useProfile } from "@/hooks/use-profile";
import { invalidarProcesso } from "@/lib/invalidar";

type EnviarOpcoes = {
  /** Executado por arquivo, após o upload e o registro na conferência. */
  aoEnviar?: (path: string, file: File) => Promise<void> | void;
  /** Mensagem de sucesso; passe null para silenciar. */
  sucesso?: string | null;
};

/**
 * Concentra o ciclo de anexo de um chamado:
 * comprimirImagem -> uploadComprovante (que registra em `anexos`) -> refresh.
 */
export function useAnexoChamado(chamadoId: string) {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const [enviando, setEnviando] = useState(false);

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["chamado", chamadoId] }),
      invalidarProcesso(qc),
    ]);

  async function enviar(
    arquivos: FileList | File[] | File | null | undefined,
    origem: OrigemAnexo,
    opcoes: EnviarOpcoes = {},
  ): Promise<string[]> {
    if (!arquivos || !profile) return [];
    const lista = arquivos instanceof File ? [arquivos] : Array.from(arquivos);
    if (!lista.length) return [];

    setEnviando(true);
    const paths: string[] = [];
    try {
      for (const bruto of lista) {
        const file = await comprimirImagem(bruto);
        const path = await uploadComprovante(file, profile.id, chamadoId, origem);
        await opcoes.aoEnviar?.(path, file);
        paths.push(path);
      }
      const { sucesso = "Anexo enviado." } = opcoes;
      if (sucesso) toast.success(sucesso);
      await refresh();
      return paths;
    } catch (e: any) {
      toast.error(e?.message ?? "Falha no upload.");
      return paths;
    } finally {
      setEnviando(false);
    }
  }

  return { enviar, enviando, refresh, profile };
}
