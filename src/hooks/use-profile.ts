import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useRouter } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import type { Perfil } from "@/lib/perfis";
import type { AreaKey } from "@/lib/area-nav";
import { aplicarSimulacao, usePerfilSimulado } from "@/lib/modo-visualizacao";

export interface Profile {
  id: string;
  nome: string | null;
  perfil: Perfil;
  /** Compatibilidade com o código legado (nav antiga). */
  area: AreaKey;
  unidade: string | null;
  ativo: boolean;
}

const CACHE_KEY = "app.profile.v2";

interface CacheEnvelope {
  userId: string;
  savedAt: number;
  profile: Profile;
}

function perfilToLegacyArea(perfil: Perfil): AreaKey {
  if (perfil === "administrador") return "admin";
  if (perfil === "manutencao") return "manutencao";
  return "comercial";
}

/* ------------------------------------------------------------------ */
/* Leitura do perfil direto das claims do access_token (sem rede)      */
/* ------------------------------------------------------------------ */

function decodeJwtPayload(token: string): Record<string, any> | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const json =
      typeof atob === "function"
        ? decodeURIComponent(
            atob(padded)
              .split("")
              .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
              .join(""),
          )
        : Buffer.from(padded, "base64").toString("utf-8");
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** Perfil embutido no token pelo hook custom_access_token_hook. Null se ausente. */
function profileFromToken(accessToken: string, userId: string): Profile | null {
  const payload = decodeJwtPayload(accessToken);
  const meta = payload?.app_metadata;
  const perfilClaim = meta?.perfil;
  if (typeof perfilClaim !== "string" || !perfilClaim) return null;
  const perfil = perfilClaim as Perfil;
  return {
    id: userId,
    nome: (payload?.user_metadata?.nome_completo as string) ?? null,
    perfil,
    area: perfilToLegacyArea(perfil),
    unidade: typeof meta?.unidade === "string" && meta.unidade ? meta.unidade : null,
    ativo: meta?.ativo !== false,
  };
}

/* ------------------------------------------------------------------ */
/* Cache local, vinculado ao usuário                                   */
/* ------------------------------------------------------------------ */

function readCacheEnvelope(): CacheEnvelope | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as CacheEnvelope;
    if (!parsed?.profile || typeof parsed.userId !== "string") return undefined;
    return parsed;
  } catch {
    return undefined;
  }
}

/** Id do usuário da sessão gravada pelo Supabase, lido de forma síncrona. */
function currentUserIdSync(): string | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (!key || !key.startsWith("sb-") || !key.endsWith("-auth-token")) continue;
      const raw = window.localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const token = parsed?.access_token ?? parsed?.currentSession?.access_token;
      if (typeof token === "string") {
        const payload = decodeJwtPayload(token);
        if (typeof payload?.sub === "string") return payload.sub;
      }
    }
  } catch {
    /* storage indisponível */
  }
  return undefined;
}

/** Último perfil conhecido — descartado se não for do usuário da sessão atual. */
export function readCachedProfile(): Profile | undefined {
  const env = readCacheEnvelope();
  if (!env) return undefined;
  const uid = currentUserIdSync();
  if (!uid || uid !== env.userId) return undefined;
  return env.profile;
}

function cachedAt(): number {
  const env = readCacheEnvelope();
  if (!env) return 0;
  const uid = currentUserIdSync();
  if (!uid || uid !== env.userId) return 0;
  return env.savedAt ?? 0;
}

function writeCachedProfile(profile: Profile | null) {
  if (typeof window === "undefined") return;
  try {
    if (profile) {
      const env: CacheEnvelope = { userId: profile.id, savedAt: Date.now(), profile };
      window.localStorage.setItem(CACHE_KEY, JSON.stringify(env));
    } else {
      window.localStorage.removeItem(CACHE_KEY);
    }
  } catch {
    /* storage indisponível — segue sem cache local */
  }
}

export function clearCachedProfile() {
  writeCachedProfile(null);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem("app.profile.v1");
    } catch {
      /* ignore */
    }
  }
}

/* ------------------------------------------------------------------ */

export function profileQueryOptions() {
  return {
    queryKey: ["profile"] as const,
    queryFn: async (): Promise<Profile | null> => {
      if (import.meta.env.VITE_APPS_SCRIPT && (supabase.auth as any).getCurrentProfile) {
        const { data, error } = await (supabase.auth as any).getCurrentProfile();
        if (error) throw error;
        const profile: Profile | null = data ? {
          id: data.id, nome: data.nome, perfil: data.perfil,
          area: perfilToLegacyArea(data.perfil), unidade: data.unidade, ativo: data.ativo,
        } : null;
        writeCachedProfile(profile);
        return profile;
      }
      // getSession() é leitura local (sem ida ao servidor).
      const { data: sessionRes } = await supabase.auth.getSession();
      const session = sessionRes.session;
      const userId = session?.user?.id;
      if (!userId || !session) {
        writeCachedProfile(null);
        return null;
      }

      // Caminho rápido: perfil já vem dentro do token (hook de access token).
      const doToken = profileFromToken(session.access_token, userId);
      if (doToken) {
        writeCachedProfile(doToken);
        return doToken;
      }

      // Fallback: hook ainda não habilitado — consulta a tabela.
      const { data } = await supabase
        .from("profiles")
        .select("id,nome,perfil,unidade,ativo")
        .eq("id", userId)
        .maybeSingle();
      if (!data) return null;
      const perfil = (data.perfil as Perfil) ?? "consulta";
      const profile: Profile = {
        id: data.id,
        nome: data.nome,
        perfil,
        area: perfilToLegacyArea(perfil),
        unidade: data.unidade,
        ativo: data.ativo,
      };
      writeCachedProfile(profile);
      return profile;
    },
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  };
}

export function useProfile() {
  const simulado = usePerfilSimulado();
  const q = useQuery(profileQueryOptions());
  // Modo de visualização do administrador: a interface responde ao perfil
  // simulado; a sessão e as políticas do banco seguem sendo as reais.
  const data = q.data ? aplicarSimulacao(q.data) : q.data;
  return { ...q, data, perfilSimulado: simulado } as typeof q & {
    perfilSimulado: Perfil | undefined;
  };
}

/**
 * Mantém o perfil em sincronia com a sessão: limpa o cache ao sair e
 * revalida quando o token renovado pertence a outro usuário.
 * Registrar uma única vez, na raiz da aplicação.
 */
export function useProfileSessionSync() {
  const qc = useQueryClient();
  const router = useRouter();
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") {
        clearCachedProfile();
        void qc.cancelQueries();
        qc.clear();
        qc.setQueryData(["profile"], null);
        qc.removeQueries({ queryKey: ["profile"] });
        // Sessão expirada durante o uso: leva ao login preservando a rota atual.
        const atual = router.state.location.href;
        if (!atual.startsWith("/auth") && atual !== "/") {
          void router.navigate({ to: "/auth", search: { redirect: atual }, replace: true });
        }
        return;
      }
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        const cached = qc.getQueryData<Profile | null>(["profile"]);
        const uid = session?.user?.id;
        const novoUsuario = !!uid && !!cached && cached.id !== uid;
        if (novoUsuario) clearCachedProfile();
        if (novoUsuario || event !== "TOKEN_REFRESHED") {
          qc.invalidateQueries({ queryKey: ["profile"] });
        } else if (session?.access_token && uid) {
          // Token renovado: a claim pode ter mudado (perfil alterado pelo admin).
          const doToken = profileFromToken(session.access_token, uid);
          if (doToken && doToken.perfil !== cached?.perfil) {
            writeCachedProfile(doToken);
            qc.setQueryData(["profile"], doToken);
          }
        }
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [qc, router]);
}
