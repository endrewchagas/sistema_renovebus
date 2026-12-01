import { cn } from "@/lib/utils";
import { VEICULO_STATUS_META, type VeiculoStatusNovo } from "@/lib/veiculo-status";

export function VeiculoStatusBadge({
  status,
  className,
}: {
  status: VeiculoStatusNovo | string;
  className?: string;
}) {
  const meta =
    VEICULO_STATUS_META[status as VeiculoStatusNovo] ?? {
      label: status,
      bg: "bg-muted",
      fg: "text-foreground",
    };
  return (
    <span
      role="status"
      aria-label={`Status: ${meta.label}`}
      className={cn(
        "inline-flex items-center rounded-md border border-transparent px-2.5 py-1 text-xs font-semibold uppercase tracking-wide",
        meta.bg,
        meta.fg,
        className,
      )}
    >
      {meta.label}
    </span>
  );
}
