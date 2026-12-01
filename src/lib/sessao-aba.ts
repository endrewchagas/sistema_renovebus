/**
 * Modo de teste opcional: sessão isolada por aba.
 *
 * Por padrão a sessão continua em localStorage (compartilhado entre abas),
 * exatamente como hoje. Abrindo a aplicação com ?sessao=aba, a aba grava uma
 * marca em sessionStorage e passa a guardar a sessão ali — permitindo testar
 * perfis diferentes lado a lado.
 */
export const MARCA_SESSAO_ABA = "modo_sessao_aba";

function sessionStorageSeguro(): Storage | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

/** Grava a marca quando a URL atual traz ?sessao=aba. */
export function registrarModoSessaoAba(): void {
  const ss = sessionStorageSeguro();
  if (!ss) return;
  try {
    const valor = new URL(window.location.href).searchParams.get("sessao");
    if (valor === "aba") ss.setItem(MARCA_SESSAO_ABA, "1");
  } catch {
    /* URL indisponível — segue no modo padrão */
  }
}

export function modoSessaoAbaAtivo(): boolean {
  const ss = sessionStorageSeguro();
  if (!ss) return false;
  try {
    return ss.getItem(MARCA_SESSAO_ABA) === "1";
  } catch {
    return false;
  }
}

/**
 * Armazenamento usado pelo cliente Supabase, decidido na criação do cliente.
 * sessionStorage apenas quando a marca existe; caso contrário, localStorage.
 */
export function storageDaSessao(): Storage | undefined {
  if (typeof window === "undefined") return undefined;
  registrarModoSessaoAba();
  if (modoSessaoAbaAtivo()) {
    const ss = sessionStorageSeguro();
    if (ss) return ss;
  }
  return window.localStorage;
}
