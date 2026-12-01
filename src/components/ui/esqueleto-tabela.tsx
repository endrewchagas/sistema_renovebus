import { cn } from "@/lib/utils";

interface Props {
  linhas?: number;
  colunas?: number;
  className?: string;
}

/** Esqueleto de carregamento para tabelas — substitui spinners soltos. */
export function EsqueletoTabela({ linhas = 5, colunas = 4, className }: Props) {
  return (
    <div
      className={cn("w-full", className)}
      role="status"
      aria-live="polite"
      aria-label="Carregando dados"
    >
      <div className="flex h-11 items-center gap-3 border-b border-border bg-secondary px-3">
        {Array.from({ length: colunas }).map((_, i) => (
          <div
            key={i}
            className="h-2.5 flex-1 rounded bg-muted-foreground/20"
          />
        ))}
      </div>
      {Array.from({ length: linhas }).map((_, r) => (
        <div
          key={r}
          className="flex h-11 items-center gap-3 border-b border-border px-3"
        >
          {Array.from({ length: colunas }).map((_, c) => (
            <div
              key={c}
              className="h-3 flex-1 animate-pulse rounded bg-muted motion-reduce:animate-none"
              style={{ animationDelay: `${(r * colunas + c) * 40}ms` }}
            />
          ))}
        </div>
      ))}
      <span className="sr-only">Carregando dados</span>
    </div>
  );
}
