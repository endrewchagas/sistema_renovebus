import { supabase } from "@/integrations/supabase/client";
import { BUCKET } from "@/lib/storage-fotos";
import { validarArquivo, contentTypeDe, extensaoSegura } from "@/lib/validar-arquivo";
import { toast } from "sonner";

/** Origem usada nos anexos que representam o documento do veículo (CRLV). */
export const ORIGEM_DOCUMENTO_VEICULO = "DOCUMENTO_VEICULO";

export interface VeiculoIdentificacao {
  id: string;
  prefixo_frota?: string | null;
  prefixo?: string | null;
  placa?: string | null;
}

/** Rótulo curto do veículo, do prefixo de frota à placa. */
export function rotuloVeiculo(v: VeiculoIdentificacao): string {
  const pre = v.prefixo_frota || v.prefixo || "—";
  return `${pre} · ${v.placa || "sem placa"}`;
}

function normalizar(txt: string): string {
  return txt
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

/**
 * Tenta descobrir a qual veículo um arquivo pertence pelo nome do arquivo,
 * comparando com a placa e depois com o prefixo de frota.
 */
export function identificarVeiculo(
  nomeArquivo: string,
  veiculos: VeiculoIdentificacao[],
): string | null {
  const alvo = normalizar(nomeArquivo);
  const porPlaca = veiculos.find((v) => {
    const placa = normalizar(v.placa ?? "");
    return placa.length >= 6 && alvo.includes(placa);
  });
  if (porPlaca) return porPlaca.id;

  const porPrefixo = veiculos.find((v) => {
    const pre = normalizar(v.prefixo_frota || v.prefixo || "");
    return pre.length >= 3 && alvo.includes(pre);
  });
  return porPrefixo?.id ?? null;
}

function tipoAnexo(file: File): "FOTO" | "DOCUMENTO" {
  return file.type.startsWith("image/") ? "FOTO" : "DOCUMENTO";
}

/** Envia o documento do veículo ao bucket privado e registra o anexo. */
export async function enviarDocumentoVeiculo(params: {
  veiculoId: string;
  file: File;
  userId: string;
  legenda?: string | null;
}): Promise<string> {
  const { veiculoId, file, userId, legenda } = params;
  const validacao = validarArquivo(file);
  if (!validacao.ok) {
    toast.error(validacao.motivo);
    throw new Error(validacao.motivo);
  }
  const ext = extensaoSegura(file);
  const path = `${userId}/veiculos/${veiculoId}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: contentTypeDe(file),
    upsert: false,
  });
  if (error) throw new Error(`Falha no upload: ${error.message}`);

  const { error: erroAnexo } = await supabase.from("anexos").insert({
    entidade_tipo: "veiculo",
    entidade_id: veiculoId,
    arquivo_url: path,
    tipo: tipoAnexo(file) as never,
    legenda: legenda || file.name,
    nome_arquivo: file.name,
    tamanho_bytes: file.size,
    origem: ORIGEM_DOCUMENTO_VEICULO,
    bucket: BUCKET,
    enviado_por: userId,
  } as never);
  if (erroAnexo) throw new Error(`Falha ao registrar o anexo: ${erroAnexo.message}`);

  return path;
}

/** Lista os documentos já anexados a um veículo. */
export async function listarDocumentosVeiculo(veiculoId: string) {
  const { data, error } = await supabase
    .from("anexos")
    .select("id, arquivo_url, legenda, nome_arquivo, criado_em, bucket")
    .eq("entidade_tipo", "veiculo")
    .eq("entidade_id", veiculoId)
    .eq("origem", ORIGEM_DOCUMENTO_VEICULO)
    .order("criado_em", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Ids dos veículos da lista que já possuem documento anexado. */
export async function veiculosComDocumento(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const { data } = await supabase
    .from("anexos")
    .select("entidade_id")
    .eq("entidade_tipo", "veiculo")
    .eq("origem", ORIGEM_DOCUMENTO_VEICULO)
    .in("entidade_id", ids);
  return new Set((data ?? []).map((a: any) => a.entidade_id as string));
}
