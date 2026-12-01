import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { modoSessaoAbaAtivo, registrarModoSessaoAba } from "@/lib/sessao-aba";

/**
 * Faixa fixa no topo indicando que esta aba está com sessão isolada.
 * Só aparece quando a aba foi aberta com ?sessao=aba.
 */
export function FaixaSessaoAba() {
  const [ativo, setAtivo] = useState(false);

  useEffect(() => {
    registrarModoSessaoAba();
    setAtivo(modoSessaoAbaAtivo());
  }, []);

  if (!ativo) return null;

  return (
    <div
      role="status"
      className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 bg-status-aguardando px-4 py-2 text-center text-sm font-semibold text-status-aguardando-foreground"
    >
      <span className="inline-flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        Modo de teste — sessão isolada nesta aba
      </span>
      <span className="text-xs font-normal opacity-90">
        Ao fechar a aba a sessão se perde; uma aba nova vai exigir novo login.
      </span>
    </div>
  );
}
