/**
 * Compressão de imagens antes do upload.
 * Arquivos que não são imagem (PDF, XML, planilhas) passam intactos.
 */
/** Maior lado (px) das fotos enviadas ao storage. */
export const FOTO_MAX_LADO = 1920;
/** Qualidade JPEG das fotos enviadas ao storage. */
export const FOTO_QUALIDADE = 0.8;
/** Maior lado (px) das fotos embutidas no PDF de orçamento. */
export const PDF_MAX_LADO = 1400;
/** Qualidade JPEG das fotos embutidas no PDF de orçamento. */
export const PDF_QUALIDADE = 0.82;

export interface OpcoesCompressao {
  /** Maior lado em pixels. Padrão 1920. */
  maxLado?: number;
  /** Qualidade JPEG entre 0 e 1. Padrão 0.8. */
  qualidade?: number;
}

export async function comprimirImagem(file: File, opcoes: OpcoesCompressao = {}): Promise<File> {
  const maxLado = opcoes.maxLado ?? FOTO_MAX_LADO;
  const qualidade = opcoes.qualidade ?? FOTO_QUALIDADE;

  if (!file.type.startsWith("image/")) return file;

  try {
    const bitmap = await createImageBitmap(file);
    const escala = Math.min(1, maxLado / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * escala);
    const h = Math.round(bitmap.height * escala);

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas indisponível");
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close?.();

    const blob: Blob | null = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", qualidade),
    );
    if (!blob) throw new Error("Falha ao gerar a imagem");

    const nome = file.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], nome, { type: "image/jpeg", lastModified: Date.now() });
  } catch (e) {
    console.warn("Não foi possível comprimir a imagem; enviando o arquivo original.", e);
    return file;
  }
}
