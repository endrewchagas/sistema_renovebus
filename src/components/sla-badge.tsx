import { cn } from "@/lib/utils";
import {
  SEMAFORO_BADGE,
  SEMAFORO_DOT,
  SEMAFORO_LABEL,
  semaforoSla,
  textoSla,
} from "@/lib/sla";

/**
 * Semáforo de SLA com o tempo restante ou de atraso escrito ao lado.
 * Use em todas as filas de chamados.
 */
export function SlaBadge({
  prazo,
  status,
  className,
  variant = "inline",
}: {
  prazo: string | null | undefined;
  status?: string | null;
  className?: string;
  variant?: "inline" | "badge";
}) {
  const s = semaforoSla(prazo, status);
  const texto = textoSla(prazo, status);
  const aria = `SLA: ${SEMAFORO_LABEL[s]} — ${texto}`;

  if (variant === "badge") {
    return (
      <span
        role="status"
        aria-label={aria}
        className={cn(
          "inline-flex items-center gap-2 rounded-md px-2.5 py-1 text-xs font-semibold",
          SEMAFORO_BADGE[s],
          className,
        )}
      >
        <span className="h-2 w-2 shrink-0 rounded-full bg-current opacity-80" />
        {SEMAFORO_LABEL[s]} · {texto}
      </span>
    );
  }

  return (
    <span
      role="status"
      aria-label={aria}
      className={cn("inline-flex items-center gap-2 text-xs font-medium", className)}
    >
      <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", SEMAFORO_DOT[s])} />
      <span className="text-foreground">{SEMAFORO_LABEL[s]}</span>
      <span className="text-muted-foreground">· {texto}</span>
    </span>
  );
}
