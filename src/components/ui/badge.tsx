import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex h-5 items-center gap-1 rounded-full border px-2 text-[10px] font-bold uppercase tracking-wide transition-colors duration-150 motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 [&_svg]:size-3 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        destructive: "border-transparent bg-destructive text-destructive-foreground",
        outline: "border-border text-foreground",
        rascunho: "border-transparent bg-status-rascunho text-status-rascunho-foreground",
        solicitado: "border-transparent bg-status-solicitado text-status-solicitado-foreground",
        analise: "border-transparent bg-status-analise text-status-analise-foreground",
        aguardando: "border-transparent bg-status-aguardando text-status-aguardando-foreground",
        emitido: "border-transparent bg-status-emitido text-status-emitido-foreground",
        aprovado: "border-transparent bg-status-aprovado text-status-aprovado-foreground",
        reprovado: "border-transparent bg-status-reprovado text-status-reprovado-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {
  /** Ícone à esquerda — a cor nunca deve carregar sozinha o significado. */
  icone?: LucideIcon;
}

function Badge({ className, variant, icone: Icone, children, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props}>
      {Icone ? <Icone aria-hidden="true" /> : null}
      {children}
    </div>
  );
}

export { Badge, badgeVariants };
