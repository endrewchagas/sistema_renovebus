import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface EstadoVazioProps {
  icone?: LucideIcon;
  titulo: string;
  descricao?: string;
  acao?: ReactNode;
  className?: string;
}

/** Estado vazio único do sistema: ícone, frase e ação opcional. */
export function EstadoVazio({
  icone: Icone = Inbox,
  titulo,
  descricao,
  acao,
  className,
}: EstadoVazioProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 px-6 py-10 text-center",
        className,
      )}
    >
      <span className="flex size-11 items-center justify-center rounded-full bg-secondary text-muted-foreground">
        <Icone className="size-5" aria-hidden="true" />
      </span>
      <p className="text-sm font-semibold text-foreground">{titulo}</p>
      {descricao ? (
        <p className="max-w-md text-xs text-muted-foreground">{descricao}</p>
      ) : null}
      {acao ? <div className="pt-1">{acao}</div> : null}
    </div>
  );
}
