/**
 * Modo de visualização por perfil (somente Administrador).
 *
 * O administrador pode ver a interface como outro perfil: rota inicial, menu,
 * telas e botões passam a seguir as regras de src/lib/acessos.ts para o perfil
 * simulado. Nada muda no usuário da sessão nem nas políticas do banco — por
 * isso toda ação de escrita fica bloqueada enquanto o modo estiver ativo.
 */
import { useSyncExternalStore } from "react";
import { PERFIL_LABEL, type Perfil } from "@/lib/perfis";

const CHAVE = "modo_visualizacao_perfil";

const ouvintes = new Set<() => void>();

function storage(): Storage | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** Perfil simulado nesta aba do navegador (undefined quando o modo está desligado). */
export function perfilSimulado(): Perfil | undefined {
  const valor = storage()?.getItem(CHAVE);
  if (!valor) return undefined;
  return valor in PERFIL_LABEL ? (valor as Perfil) : undefined;
}

export function modoVisualizacaoAtivo(): boolean {
  return perfilSimulado() !== undefined;
}

function notificar() {
  ouvintes.forEach((fn) => fn());
}

export function definirPerfilSimulado(perfil: Perfil | null) {
  const s = storage();
  if (!s) return;
  if (perfil) s.setItem(CHAVE, perfil);
  else s.removeItem(CHAVE);
  notificar();
}

function inscrever(fn: () => void) {
  ouvintes.add(fn);
  return () => {
    ouvintes.delete(fn);
  };
}

/** Perfil simulado, reativo. */
export function usePerfilSimulado(): Perfil | undefined {
  return useSyncExternalStore(
    inscrever,
    () => perfilSimulado(),
    () => undefined,
  );
}

/**
 * Aplica a simulação sobre o perfil real. Só tem efeito quando o usuário é
 * administrador: nenhum outro perfil consegue ativar o modo.
 */
export function aplicarSimulacao<T extends { perfil: Perfil }>(profile: T): T {
  const simulado = perfilSimulado();
  if (!simulado || profile.perfil !== "administrador") return profile;
  return { ...profile, perfil: simulado };
}

/* ------------------------------------------------------------------ */
/* Bloqueio de escrita                                                 */
/* ------------------------------------------------------------------ */

let bloqueioInstalado = false;
let avisar: (() => void) | undefined;

/** Funções do banco que apenas consultam — continuam liberadas no modo. */
const RPC_LEITURA =
  /^(pode_|has_|tem_|is_|get_|perfil_|avaliar_|previa_|total_|valor_|chamado_tipo_perfis|cliente_gestao|oportunidade_do_veiculo)/;


export function registrarAvisoBloqueio(fn: () => void) {
  avisar = fn;
}

/** Intercepta chamadas de escrita ao backend enquanto o modo estiver ativo. */
export function instalarBloqueioDeEscrita() {
  if (bloqueioInstalado || typeof window === "undefined") return;
  bloqueioInstalado = true;
  const original = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    if (modoVisualizacaoAtivo()) {
      const metodo = (
        init?.method ??
        (input instanceof Request ? input.method : "GET")
      ).toUpperCase();
      const url = input instanceof Request ? input.url : String(input);
      const backend = /\/rest\/v1\/|\/storage\/v1\/|\/functions\/v1\//.test(url);
      const escrita = metodo !== "GET" && metodo !== "HEAD" && metodo !== "OPTIONS";
      // Consultas via RPC também usam POST: as de leitura seguem liberadas por
      // prefixo; qualquer outra gravação é barrada no modo de conferência.
      const rpc = /\/rest\/v1\/rpc\/([a-z0-9_]+)/i.exec(url)?.[1] ?? "";
      const leituraRpc = rpc !== "" && RPC_LEITURA.test(rpc);
      if (backend && escrita && !leituraRpc) {

        avisar?.();
        return new Response(
          JSON.stringify({
            message: "Modo de visualização: ações de escrita estão bloqueadas.",
          }),
          { status: 403, headers: { "content-type": "application/json" } },
        );
      }
    }
    return original(input as never, init);
  };
}
