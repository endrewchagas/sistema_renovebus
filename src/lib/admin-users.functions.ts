import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const ROLES = [
  "ADMIN",
  "COMERCIAL",
  "GERENTE_COMERCIAL",
  "DIRETORIA",
  "MANUTENCAO",
  "DOCUMENTACAO",
  "MULTAS_DEBITOS",
  "FINANCEIRO",
  "CONSULTA",
] as const;
export type UserRole = (typeof ROLES)[number];

/** Acesso efetivo do sistema é lido de profiles.perfil — manter em sincronia com role. */
const PERFIL_DE_ROLE: Record<UserRole, string> = {
  ADMIN: "administrador",
  COMERCIAL: "comercial",
  GERENTE_COMERCIAL: "gerente_comercial",
  DIRETORIA: "diretoria",
  MANUTENCAO: "manutencao",
  DOCUMENTACAO: "documentacao",
  MULTAS_DEBITOS: "multas_debitos",
  FINANCEIRO: "financeiro",
  CONSULTA: "consulta",
};

const AREA_DE_ROLE: Record<UserRole, string> = {
  ADMIN: "admin",
  COMERCIAL: "comercial",
  GERENTE_COMERCIAL: "comercial",
  DIRETORIA: "diretoria",
  MANUTENCAO: "manutencao",
  DOCUMENTACAO: "documentacao",
  MULTAS_DEBITOS: "multas_debitos",
  FINANCEIRO: "financeiro",
  CONSULTA: "consulta",
};

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase
    .from("profiles")
    .select("role, ativo")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.role !== "ADMIN" || !data.ativo) {
    throw new Error("Acesso restrito ao Administrador.");
  }
}

export const listUsers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    // E-mail não é legível pelo cliente; leitura privilegiada após validar o admin.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select("id, nome_completo, email, role, ativo, unidade, created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data ?? [];
  });


export const createUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        email: z.string().email(),
        password: z.string().min(6),
        nome_completo: z.string().min(2),
        role: z.enum(ROLES),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { nome_completo: data.nome_completo },
    });
    if (error) throw new Error(error.message);
    const uid = created.user!.id;
    const { error: upErr } = await (supabaseAdmin.from("profiles") as any)
      .update({
        nome_completo: data.nome_completo,
        nome: data.nome_completo,
        email: data.email,
        role: data.role,
        perfil: PERFIL_DE_ROLE[data.role],
        area: AREA_DE_ROLE[data.role],
        ativo: true,
      })
      .eq("id", uid);
    if (upErr) throw new Error(upErr.message);
    return { id: uid };
  });

export const updateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: z.string().uuid(),
        nome_completo: z.string().min(2).optional(),
        role: z.enum(ROLES).optional(),
        ativo: z.boolean().optional(),
        unidade: z.string().max(120).nullable().optional(),
      })
      .parse(d),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const patch: Record<string, unknown> = {};
    if (data.nome_completo !== undefined) {
      patch.nome_completo = data.nome_completo;
      patch.nome = data.nome_completo;
    }
    if (data.role !== undefined) {
      patch.role = data.role;
      patch.perfil = PERFIL_DE_ROLE[data.role];
      patch.area = AREA_DE_ROLE[data.role];
    }
    if (data.ativo !== undefined) patch.ativo = data.ativo;
    if (data.unidade !== undefined) patch.unidade = data.unidade?.trim() || null;

    // Não deixar o sistema sem administrador ativo.
    if (data.role !== undefined || data.ativo !== undefined) {
      const { data: alvo } = await (supabaseAdmin.from("profiles") as any)
        .select("role, ativo")
        .eq("id", data.id)
        .maybeSingle();
      const deixaDeSerAdmin =
        alvo?.role === "ADMIN" &&
        alvo?.ativo &&
        ((data.role !== undefined && data.role !== "ADMIN") || data.ativo === false);
      if (deixaDeSerAdmin) {
        const { count } = await (supabaseAdmin.from("profiles") as any)
          .select("id", { count: "exact", head: true })
          .eq("role", "ADMIN")
          .eq("ativo", true);
        if ((count ?? 0) <= 1) {
          throw new Error("É necessário manter ao menos um administrador ativo.");
        }
      }
    }

    const { error } = await (supabaseAdmin.from("profiles") as any).update(patch).eq("id", data.id);
    if (error) throw new Error(error.message);

    // O perfil viaja dentro do token: a mudança só vale no próximo token emitido.
    // Marcamos o usuário para reautenticação e avisamos o administrador.
    let reautenticar = false;
    if (data.role !== undefined) {
      reautenticar = true;
      await supabaseAdmin.auth.admin.updateUserById(data.id, {
        app_metadata: { perfil_reautenticar_em: new Date().toISOString() },
      });
    }
    return { ok: true, reautenticar };
  });

export const deleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    if (data.id === context.userId) {
      throw new Error("Você não pode excluir a própria conta.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: alvo } = await (supabaseAdmin.from("profiles") as any)
      .select("role, ativo")
      .eq("id", data.id)
      .maybeSingle();
    if (alvo?.role === "ADMIN" && alvo?.ativo) {
      const { count } = await (supabaseAdmin.from("profiles") as any)
        .select("id", { count: "exact", head: true })
        .eq("role", "ADMIN")
        .eq("ativo", true);
      if ((count ?? 0) <= 1) {
        throw new Error("É necessário manter ao menos um administrador ativo.");
      }
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.id);
    if (error) throw new Error(error.message);
    await (supabaseAdmin.from("profiles") as any).delete().eq("id", data.id);
    return { ok: true };
  });

export const resetUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ id: z.string().uuid(), password: z.string().min(6) }).parse(d),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.id, {
      password: data.password,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
