import { supabase } from "@/integrations/supabase/client";

export const BUCKET = "laudo-fotos";
export const BUCKET_RESTRITO = "documentos-restritos";

/** Converte uma URL (pública ou já em path) para o caminho dentro do bucket. */
export function toStoragePath(urlOrPath: string): string {
  for (const b of [BUCKET, BUCKET_RESTRITO]) {
    const marker = `/${b}/`;
    const i = urlOrPath.indexOf(marker);
    if (i !== -1) return urlOrPath.slice(i + marker.length).split("?")[0];
  }
  return urlOrPath.replace(/^\/+/, "").split("?")[0];
}

export type AnexoAssinavel = { url: string; bucket?: string | null };

/**
 * Gera URLs assinadas (buckets privados) para exibir os anexos.
 * Aceita caminhos soltos ou pares {url, bucket}. Quando o bucket não é informado,
 * ele é descoberto na tabela `anexos` (coluna bucket) e, na falta, assume `laudo-fotos`.
 */
export async function signFotos(
  itens: Array<string | AnexoAssinavel>,
  expiresIn = 3600,
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (itens.length === 0) return out;

  const lista: AnexoAssinavel[] = itens.map((i) => (typeof i === "string" ? { url: i } : i));

  // Descobre o bucket registrado dos anexos que vieram sem essa informação.
  const semBucket = lista.filter((i) => !i.bucket).map((i) => i.url);
  const mapaBucket = new Map<string, string>();
  if (semBucket.length > 0) {
    const { data } = await supabase
      .from("anexos")
      .select("arquivo_url,bucket")
      .in("arquivo_url", semBucket);
    (data ?? []).forEach((r: any) => {
      if (r?.arquivo_url) mapaBucket.set(r.arquivo_url, r.bucket || BUCKET);
    });
  }

  // Agrupa por bucket para assinar em lote.
  const grupos = new Map<string, AnexoAssinavel[]>();
  for (const item of lista) {
    const bucket = item.bucket || mapaBucket.get(item.url) || BUCKET;
    const atual = grupos.get(bucket) ?? [];
    atual.push(item);
    grupos.set(bucket, atual);
  }

  for (const [bucket, grupo] of grupos) {
    const paths = grupo.map((g) => toStoragePath(g.url));
    const { data } = await supabase.storage.from(bucket).createSignedUrls(paths, expiresIn);
    (data ?? []).forEach((d, idx) => {
      if (d.signedUrl) out[grupo[idx].url] = d.signedUrl;
    });
  }

  return out;
}
