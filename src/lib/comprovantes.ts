import { supabase } from "@/integrations/supabase/client";
import { BUCKET, BUCKET_RESTRITO } from "@/lib/storage-fotos";
import { validarArquivo, contentTypeDe, extensaoSegura } from "@/lib/validar-arquivo";
import { toast } from "sonner";

/** Origem do anexo — usada para agrupar a conferência no painel do chamado. */
export type OrigemAnexo =
  | "COMPROVANTE_DEBITO"
  | "COMPROVANTE_RECEBIMENTO"
  | "DOCUMENTO_CLIENTE"
  | "DOCUMENTO_ORGAO"
  | "CONTRATO_ASSINADO"
  | "EVIDENCIA_TRANSFERENCIA"
  | "FOTO_PREPARACAO"
  | "FOTO_ORCAMENTO"
  | "FOTO_EMBARCADOS"
  | "NOTA_FISCAL"
  | "TERMO_ENTREGA"
  | "ENTREGA_CHECKLIST"
  | "DOCUMENTO_VEICULO";

export const ORIGEM_ANEXO_LABEL: Record<string, string> = {
  COMPROVANTE_DEBITO: "Comprovantes de multas e débitos",
  COMPROVANTE_RECEBIMENTO: "Comprovantes de recebimento",
  DOCUMENTO_CLIENTE: "Documentos do cliente (contrato)",
  DOCUMENTO_ORGAO: "Documentos de baixa/órgãos",
  CONTRATO_ASSINADO: "Contrato assinado",
  EVIDENCIA_TRANSFERENCIA: "Evidência de transferência",
  FOTO_PREPARACAO: "Fotos da preparação",
  FOTO_ORCAMENTO: "Fotos do orçamento",
  FOTO_EMBARCADOS: "Fotos da retirada de embarcados",
  NOTA_FISCAL: "Nota fiscal",
  TERMO_ENTREGA: "Termo de entrega",
  ENTREGA_CHECKLIST: "Checklist de entrega",
  DOCUMENTO_VEICULO: "Documento do veículo (CRLV)",
  OUTROS: "Outros anexos",
};

/** Origens que guardam documento pessoal/sensível — vão para o bucket restrito. */
const ORIGENS_RESTRITAS = new Set([
  "DOCUMENTO_CLIENTE",
  "COMPROVANTE_RECEBIMENTO",
  "CONTRATO_ASSINADO",
  "NOTA_FISCAL",
  "EVIDENCIA_TRANSFERENCIA",
  "DOCUMENTO_ORGAO",
]);

/** Escolhe o bucket a partir da origem do anexo. Evidência fotográfica fica em laudo-fotos. */
export function bucketDaOrigem(origem?: OrigemAnexo | string): string {
  return origem && ORIGENS_RESTRITAS.has(origem) ? BUCKET_RESTRITO : BUCKET;
}

function tipoAnexo(file: File): "FOTO" | "DOCUMENTO" | "COMPROVANTE" {
  if (file.type.startsWith("image/")) return "FOTO";
  return "DOCUMENTO";
}

/**
 * Registra o anexo na tabela central de conferência.
 * Não interrompe o fluxo caso a linha de conferência falhe — o caminho já foi salvo.
 */
export async function registrarAnexo(params: {
  chamadoId: string;
  path: string;
  file: File;
  userId: string;
  origem: OrigemAnexo;
  bucket?: string;
}) {
  await supabase.from("anexos").insert({
    entidade_tipo: "chamado",
    entidade_id: params.chamadoId,
    arquivo_url: params.path,
    tipo: tipoAnexo(params.file) as never,
    legenda: params.file.name,
    nome_arquivo: params.file.name,
    tamanho_bytes: params.file.size,
    origem: params.origem,
    bucket: params.bucket ?? bucketDaOrigem(params.origem),
    enviado_por: params.userId,
  } as never);
}

/** Faz upload de um comprovante/documento e devolve o caminho no bucket. */
export async function uploadComprovante(
  file: File,
  userId: string,
  chamadoId: string,
  origem?: OrigemAnexo,
): Promise<string> {
  const validacao = validarArquivo(file);
  if (!validacao.ok) {
    toast.error(validacao.motivo);
    throw new Error(validacao.motivo);
  }
  const ext = extensaoSegura(file);
  const path = `${userId}/chamados/${chamadoId}/${crypto.randomUUID()}.${ext}`;
  const bucket = bucketDaOrigem(origem);
  const { error } = await supabase.storage.from(bucket).upload(path, file, {
    contentType: contentTypeDe(file),
    upsert: false,
  });
  if (error) throw new Error(`Falha no upload: ${error.message}`);
  if (origem) {
    await registrarAnexo({ chamadoId, path, file, userId, origem, bucket });
  }
  return path;
}
