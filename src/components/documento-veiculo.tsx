import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2, ShieldCheck, AlertTriangle } from "lucide-react";
import { Card } from "@/components/ui/card";
import { AnexoVisualizador } from "@/components/anexo-visualizador";
import { EntradaArquivo } from "@/components/entrada-arquivo";
import { comprimirImagem } from "@/lib/comprimir-imagem";
import { supabase } from "@/integrations/supabase/client";
import { enviarDocumentoVeiculo, listarDocumentosVeiculo } from "@/lib/documento-veiculo";

/**
 * Anexo unitário do documento do veículo (CRLV).
 * A Documentação e o Multas e débitos só podem ser acionados depois deste anexo.
 */
export function DocumentoVeiculo({ veiculoId }: { veiculoId: string }) {
  const qc = useQueryClient();
  const [enviando, setEnviando] = useState(false);

  const docs = useQuery({
    queryKey: ["veiculo", veiculoId, "documentos"],
    queryFn: () => listarDocumentosVeiculo(veiculoId),
  });

  async function selecionar(arquivos: FileList | File[] | null) {
    const lista = arquivos ? Array.from(arquivos) : [];
    if (lista.length === 0) return;
    setEnviando(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const userId = auth.user?.id;
      if (!userId) throw new Error("Sessão expirada. Entre novamente.");
      for (const bruto of lista) {
        const file = await comprimirImagem(bruto);
        await enviarDocumentoVeiculo({ veiculoId, file, userId });
      }
      toast.success("Documento anexado ao veículo.");
      await qc.invalidateQueries({ queryKey: ["veiculo", veiculoId] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao anexar o documento.");
    } finally {
      setEnviando(false);
    }
  }


  const total = docs.data?.length ?? 0;

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-foreground">Documento do veículo</h3>
          <p className="text-xs text-muted-foreground">
            CRLV ou documento equivalente. Obrigatório para acionar Documentação e Multas e débitos.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {docs.isLoading ? null : total > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-1 text-xs font-semibold text-secondary-foreground">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> {total} anexado(s)
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs font-semibold text-muted-foreground">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Pendente
            </span>
          )}
          {enviando && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />}
          <EntradaArquivo
            accept="image/*,application/pdf"
            multiple
            size="sm"
            desabilitado={enviando}
            rotuloArquivo="Anexar documento"
            rotuloCamera="Fotografar documento"
            onArquivos={(f) => void selecionar(f)}
          />
        </div>
      </div>

      {total > 0 && (
        <div className="mt-3 flex flex-wrap gap-3">
          {(docs.data ?? []).map((d: any) => (
            <AnexoVisualizador
              key={d.id}
              caminho={d.arquivo_url}
              nome={d.nome_arquivo}
              legenda={d.legenda}
            />
          ))}
        </div>
      )}
    </Card>
  );
}
