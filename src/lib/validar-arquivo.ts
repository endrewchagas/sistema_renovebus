/**
 * Validação única de arquivos enviados ao Storage.
 * Usada por comprovantes.ts e documento-veiculo.ts — não duplicar em outro lugar.
 */

export const TAMANHO_MAXIMO_BYTES = 15 * 1024 * 1024;

/** Allowlist de tipos aceitos e as extensões válidas de cada um. */
const ALLOWLIST: Record<string, string[]> = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "application/pdf": ["pdf"],
};

export const MIMES_ACEITOS = Object.keys(ALLOWLIST);
export const ACCEPT_ATTR = MIMES_ACEITOS.join(",");

const MSG_FORMATO = "Formato não aceito. Envie JPG, PNG, WEBP ou PDF.";
const MSG_TAMANHO = "Arquivo acima de 15 MB. Reduza ou envie em partes.";

export type ResultadoValidacao = { ok: true } | { ok: false; motivo: string };

function extensaoDe(nome: string): string {
  const partes = nome.split(".");
  return partes.length > 1 ? partes.pop()!.toLowerCase() : "";
}

export function validarArquivo(file: File): ResultadoValidacao {
  const tipo = (file.type || "").toLowerCase();
  const extensoes = ALLOWLIST[tipo];
  if (!extensoes) return { ok: false, motivo: MSG_FORMATO };

  // file.type e extensão precisam concordar — divergência é rejeitada.
  const ext = extensaoDe(file.name);
  if (!ext || !extensoes.includes(ext)) return { ok: false, motivo: MSG_FORMATO };

  if (file.size > TAMANHO_MAXIMO_BYTES) return { ok: false, motivo: MSG_TAMANHO };

  return { ok: true };
}

/** contentType seguro: nunca use file.type direto no upload. */
export function contentTypeDe(file: File): string {
  const tipo = (file.type || "").toLowerCase();
  return ALLOWLIST[tipo] ? tipo : "application/octet-stream";
}

/** Extensão segura para compor o caminho no bucket. */
export function extensaoSegura(file: File): string {
  const tipo = (file.type || "").toLowerCase();
  const permitidas = ALLOWLIST[tipo];
  if (!permitidas) return "bin";
  const ext = extensaoDe(file.name);
  return permitidas.includes(ext) ? ext : permitidas[0];
}
