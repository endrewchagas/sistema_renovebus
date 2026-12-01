import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

// Planilhas frequentemente trazem prefixo/renavam como número.
const txt = (max: number) =>
  z.preprocess(
    (v) => (v === null || v === undefined || v === "" ? null : String(v).trim()),
    z.string().max(max).nullable(),
  );
const txtReq = (max: number) =>
  z.preprocess((v) => (v === null || v === undefined ? "" : String(v).trim()), z.string().min(1).max(max));
const num = z.preprocess(
  (v) => (v === null || v === undefined || v === "" ? null : typeof v === "number" ? v : Number(String(v).replace(/[^\d.-]/g, ""))),
  z.number().finite().nullable(),
);
const int = z.preprocess(
  (v) => (v === null || v === undefined || v === "" ? null : Math.trunc(Number(v))),
  z.number().int().nullable(),
);

const rowSchema = z.object({
  prefixo_frota: txtReq(64),
  placa: txtReq(16),
  renavam: txt(32).optional(),
  ano_fabricacao: int.optional(),
  ano_modelo: int.optional(),
  marca: txt(64).optional(),
  modelo_chassi: txt(120).optional(),
  quilometragem: num.optional(),
  config_eixos: txt(32).optional(),
  marca_carroceria: txt(64).optional(),
  modelo_carroceria: txt(120).optional(),
  acessorios: txt(500).optional(),
  capacidade: int.optional(),
  operacao: txt(64).optional(),
  tipo: txt(64).optional(),
  empresa: txt(120).optional(),
  regional: txt(120).optional(),
  ata_validacao: int.optional(),
  preco_ata: num.optional(),
  filial: txt(64).optional(),
  uf: txt(2).optional(),
});

const inputSchema = z.object({
  rows: z.array(rowSchema).min(1).max(5000),
});

type Linha = z.infer<typeof rowSchema>;

/** Colunas do veículo que a planilha pode preencher, na ordem de conferência. */
const COLUNAS_COMPLEMENTAVEIS = [
  "renavam",
  "ano_fabricacao",
  "ano_modelo",
  "marca",
  "modelo",
  "modelo_chassi",
  "quilometragem",
  "config_eixos",
  "marca_carroceria",
  "modelo_carroceria",
  "acessorios",
  "capacidade",
  "operacao",
  "tipo",
  "empresa",
  "regional",
  "ata_validacao",
  "preco_ata",
  "filial",
  "unidade",
  "uf",
] as const;

/** Converte uma linha da planilha nas colunas da tabela de veículos. */
function paraColunas(r: Linha): Record<string, unknown> {
  return {
    prefixo: r.prefixo_frota,
    prefixo_frota: r.prefixo_frota,
    placa: r.placa.toUpperCase(),
    renavam: r.renavam || null,
    ano_fabricacao: r.ano_fabricacao ?? null,
    ano_modelo: r.ano_modelo ?? null,
    marca: r.marca || null,
    modelo: r.modelo_chassi || null,
    modelo_chassi: r.modelo_chassi || null,
    quilometragem: r.quilometragem ?? null,
    config_eixos: r.config_eixos || null,
    marca_carroceria: r.marca_carroceria || null,
    modelo_carroceria: r.modelo_carroceria || null,
    acessorios: r.acessorios || null,
    capacidade: r.capacidade ?? null,
    operacao: r.operacao || null,
    tipo: r.tipo || null,
    empresa: r.empresa || null,
    regional: r.regional || null,
    ata_validacao: r.ata_validacao ?? null,
    preco_ata: r.preco_ata ?? null,
    filial: r.filial || r.empresa || null,
    unidade: r.filial || r.empresa || null,
    uf: r.uf ? r.uf.toUpperCase() : null,
  };
}


const vazio = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

export const importarVeiculos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => inputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error: adminErr } = await context.supabase.rpc("tem_perfil", {
      _perfis: ["administrador"],
    });
    if (adminErr) throw new Error(adminErr.message);
    if (!isAdmin) throw new Error("Apenas administradores podem importar veículos.");

    // UF ausente na planilha: 1) coluna UF, 2) REGIONAL quando for sigla, 3) de-para de unidades.
    for (const r of data.rows) {
      if (r.uf) continue;
      const reg = String(r.regional ?? "").trim().toUpperCase();
      if (/^[A-Z]{2}$/.test(reg)) r.uf = reg;
    }

    const { data: unidades } = await context.supabase
      .from("unidades_operacionais")
      .select("nome,uf");
    const ufPorUnidade = new Map<string, string>(
      (unidades ?? [])
        .filter((u: any) => u.uf)
        .map((u: any) => [String(u.nome).trim().toUpperCase(), String(u.uf).toUpperCase()]),
    );
    for (const r of data.rows) {
      if (r.uf) continue;
      const chave = String(r.filial ?? r.empresa ?? "").trim().toUpperCase();
      const uf = chave ? ufPorUnidade.get(chave) : undefined;
      if (uf) r.uf = uf;
    }

    const recusadas: { placa: string; motivo: string }[] = [];
    const placasLote = new Set<string>();
    const dedup = data.rows.filter((r) => {
      const p = r.placa.toUpperCase();
      if (placasLote.has(p)) {
        recusadas.push({ placa: p, motivo: "Placa repetida no arquivo" });
        return false;
      }
      placasLote.add(p);
      return true;
    });

    const placas = Array.from(placasLote);
    // Colunas financeiras de veiculos exigem permissão comercial; o perfil
    // administrador já foi verificado acima, então lê com o cliente privilegiado.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existentes, error: exErr } = await supabaseAdmin
      .from("veiculos")
      .select("*")
      .in("placa", placas);
    if (exErr) throw new Error(exErr.message);
    const porPlaca = new Map<string, any>(
      (existentes ?? []).map((r: any) => [String(r.placa).toUpperCase(), r]),
    );

    // 1) Novos veículos
    const novos = dedup.filter((r) => !porPlaca.has(r.placa.toUpperCase()));
    let inseridos: any[] = [];
    if (novos.length > 0) {
      const { data: ins, error } = await context.supabase
        .from("veiculos")
        .insert(
          novos.map((r) => ({
            ...paraColunas(r),
            status_veiculo: "DISPONIVEL" as const,
            criado_por: context.userId,
          })) as any,
        )
        .select("id, placa");
      if (error) throw new Error(error.message);
      inseridos = ins ?? [];
      for (const v of inseridos as any[]) {
        await context.supabase.rpc("auditar", {
          _ent_tipo: "veiculo",
          _ent_id: v.id,
          _acao: "IMPORTACAO",
          _campo: "placa",
          _antes: null,
          _depois: v.placa,
        } as never);
      }
    }

    // 2) Existentes: preenche apenas o que está vazio no banco.
    // A complementação toca colunas de preço (preco_ata), que o cliente não pode
    // alterar por UPDATE direto — usa o cliente privilegiado do servidor.
    let complementados = 0;
    let camposPreenchidos = 0;
    const auditoria: any[] = [];
    for (const r of dedup) {
      const atual = porPlaca.get(r.placa.toUpperCase());
      if (!atual) continue;
      const novosValores = paraColunas(r);
      const patch: Record<string, unknown> = {};
      for (const col of COLUNAS_COMPLEMENTAVEIS) {
        const valor = novosValores[col];
        if (!vazio(valor) && vazio(atual[col])) patch[col] = valor;
      }
      const chaves = Object.keys(patch);
      if (chaves.length === 0) continue;
      const { error } = await (supabaseAdmin.from("veiculos") as any).update(patch).eq("id", atual.id);

      if (error) {
        recusadas.push({ placa: atual.placa, motivo: error.message });
        continue;
      }
      complementados += 1;
      camposPreenchidos += chaves.length;
      chaves.forEach((c) =>
        auditoria.push({
          _ent_tipo: "veiculo",
          _ent_id: atual.id,
          _acao: "IMPORTACAO_COMPLEMENTO",
          _campo: c,
          _antes: null,
          _depois: String(patch[c]),
        }),
      );
    }
    for (const evento of auditoria) {
      await context.supabase.rpc("auditar", evento as never);
    }

    return {
      inseridos: inseridos.length,
      complementados,
      campos_preenchidos: camposPreenchidos,
      ignorados_existentes: dedup.length - inseridos.length,
      recusadas,
    };
  });
