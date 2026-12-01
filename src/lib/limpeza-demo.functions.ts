import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const apagarDadosTeste = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ confirmacao: z.string() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: profile, error: perfilErro } = await context.supabase
      .from("profiles")
      .select("perfil, ativo")
      .eq("id", context.userId)
      .maybeSingle();
    if (perfilErro) throw new Error(perfilErro.message);
    if (!profile?.ativo || profile.perfil !== "administrador") {
      throw new Error("Acesso restrito ao Administrador.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: limpeza, error: limpezaErro } = await supabaseAdmin.rpc(
      "resetar_dados_demonstracao",
      { p_confirmacao: data.confirmacao },
    );
    if (limpezaErro) throw new Error(limpezaErro.message);

    const payload = (limpeza ?? {}) as Record<string, unknown>;
    const recebidos = Array.isArray(payload.arquivos) ? payload.arquivos : [];
    const arquivosPorChave = new Map<string, { bucket: string; path: string; arquivo_url: string }>();
    for (const item of recebidos) {
      const arquivo = item as Record<string, unknown>;
      const bucket = String(arquivo.bucket ?? "").trim();
      const path = String(arquivo.path ?? "").trim().replace(/^\/+/, "").split("?")[0];
      const arquivoUrl = String(arquivo.arquivo_url ?? "");
      if (bucket && path) arquivosPorChave.set(`${bucket}/${path}`, { bucket, path, arquivo_url: arquivoUrl });
    }
    const arquivos = Array.from(arquivosPorChave.values());

    const falhas: Array<{ bucket: string; path: string; erro: string }> = [];
    const existenciaAntes = new Map<string, boolean>();
    const porBucket = new Map<string, string[]>();
    for (const arquivo of arquivos) {
      const atual = porBucket.get(arquivo.bucket) ?? [];
      atual.push(arquivo.path);
      porBucket.set(arquivo.bucket, atual);
    }

    async function existeArquivo(bucket: string, path: string): Promise<{ existe: boolean; erro?: string }> {
      const partes = path.split("/").filter(Boolean);
      const nome = partes.pop();
      if (!nome) return { existe: false, erro: "Caminho inválido" };
      const pasta = partes.join("/");
      const { data: existentes, error } = await supabaseAdmin.storage
        .from(bucket)
        .list(pasta, { limit: 100, search: nome });
      if (error) return { existe: false, erro: error.message };
      return { existe: (existentes ?? []).some((item) => item.name === nome) };
    }

    for (const arquivo of arquivos) {
      const chave = `${arquivo.bucket}/${arquivo.path}`;
      const antes = await existeArquivo(arquivo.bucket, arquivo.path);
      existenciaAntes.set(chave, antes.existe);
      if (antes.erro) falhas.push({ bucket: arquivo.bucket, path: arquivo.path, erro: antes.erro });
    }

    for (const [bucket, paths] of porBucket) {
      for (let i = 0; i < paths.length; i += 100) {
        const lote = paths.slice(i, i + 100);
        const { error } = await supabaseAdmin.storage.from(bucket).remove(lote);
        if (error) {
          lote.forEach((path) => falhas.push({ bucket, path, erro: error.message }));
        }
      }
    }

    const orfaos: Array<{ bucket: string; path: string; erro?: string }> = [];
    let encontrados = 0;
    let removidos = 0;
    for (const arquivo of arquivos) {
      const chave = `${arquivo.bucket}/${arquivo.path}`;
      const existiaAntes = existenciaAntes.get(chave) ?? false;
      if (existiaAntes) encontrados += 1;
      const depois = await existeArquivo(arquivo.bucket, arquivo.path);
      if (depois.erro) {
        orfaos.push({ bucket: arquivo.bucket, path: arquivo.path, erro: depois.erro });
        continue;
      }
      if (depois.existe) {
        const falha = falhas.find((item) => item.bucket === arquivo.bucket && item.path === arquivo.path);
        orfaos.push({ bucket: arquivo.bucket, path: arquivo.path, erro: falha?.erro });
      } else if (existiaAntes) {
        removidos += 1;
      }
    }

    return {
      registros: {
        veiculos: Number(payload.veiculos ?? 0),
        chamados: Number(payload.chamados ?? 0),
        orcamentos: Number(payload.orcamentos ?? 0),
        oportunidades: Number(payload.oportunidades ?? 0),
        clientes: Number(payload.clientes ?? 0),
        anexos: Number(payload.anexos ?? 0),
      },
      arquivos: {
        previstos: arquivos.length,
        encontrados,
        ausentes_antes: arquivos.length - encontrados,
        removidos,
        orfaos,
        falhas,
      },
    };
  });