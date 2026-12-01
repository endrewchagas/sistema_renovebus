import {
  FileText,
  Send,
  Search,
  Clock,
  FileCheck2,
  CheckCircle2,
  XCircle,
  Ban,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type PedidoStatus =
  | "RASCUNHO"
  | "SOLICITADO"
  | "EM_ANALISE"
  | "AGUARDANDO_INFO"
  | "LAUDO_EMITIDO"
  | "APROVADO"
  | "REPROVADO"
  | "CANCELADO";

const STATUS_META: Record<
  PedidoStatus,
  { label: string; icon: LucideIcon; bg: string; fg: string }
> = {
  RASCUNHO: { label: "Rascunho", icon: FileText, bg: "bg-status-rascunho", fg: "text-status-rascunho-foreground" },
  SOLICITADO: { label: "Solicitado", icon: Send, bg: "bg-status-solicitado", fg: "text-status-solicitado-foreground" },
  EM_ANALISE: { label: "Em análise", icon: Search, bg: "bg-status-analise", fg: "text-status-analise-foreground" },
  AGUARDANDO_INFO: { label: "Aguardando info", icon: Clock, bg: "bg-status-aguardando", fg: "text-status-aguardando-foreground" },
  LAUDO_EMITIDO: { label: "Laudo emitido", icon: FileCheck2, bg: "bg-status-emitido", fg: "text-status-emitido-foreground" },
  APROVADO: { label: "Aprovado", icon: CheckCircle2, bg: "bg-status-aprovado", fg: "text-status-aprovado-foreground" },
  REPROVADO: { label: "Reprovado", icon: XCircle, bg: "bg-status-reprovado", fg: "text-status-reprovado-foreground" },
  CANCELADO: { label: "Cancelado", icon: Ban, bg: "bg-status-rascunho", fg: "text-status-rascunho-foreground" },
};

export function StatusBadge({
  status,
  className,
}: {
  status: PedidoStatus | string;
  className?: string;
}) {
  const meta = STATUS_META[status as PedidoStatus] ?? STATUS_META.RASCUNHO;
  const Icon = meta.icon;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-transparent px-3 py-1 text-sm font-semibold",
        meta.bg,
        meta.fg,
        className,
      )}
      role="status"
      aria-label={`Status: ${meta.label}`}
    >
      <Icon className="size-4" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export { STATUS_META };
