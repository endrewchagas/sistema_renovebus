import { useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";

export interface MetaDado {
  rotulo: string;
  valor: ReactNode;
}

interface Props {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  back?: boolean;
  fallbackTo?: string;
  /** Bloco de metadados à direita: rótulo em cima, valor embaixo. */
  meta?: MetaDado[];
  /** Faixa de perfil exibida ao lado do título. */
  perfil?: ReactNode;
}

export function PageHeader({
  title,
  subtitle,
  actions,
  back,
  fallbackTo = "/dashboard",
  meta,
  perfil,
}: Props) {
  const router = useRouter();
  function goBack() {
    const canGoBack = import.meta.env.VITE_APPS_SCRIPT === "true"
      ? router.history.canGoBack()
      : typeof window !== "undefined" && window.history.length > 1;
    if (canGoBack) {
      router.history.back();
    } else {
      router.navigate({ to: fallbackTo as never });
    }
  }
  return (
    <div className="mb-5 flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
      <div className="flex min-w-0 items-center gap-3">
        {back ? (
          <Button variant="ghost" size="icon" onClick={goBack} aria-label="Voltar">
            <ArrowLeft className="h-5 w-5" />
          </Button>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-bold leading-tight text-foreground">{title}</h1>
            {perfil}
          </div>
          {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      {meta && meta.length > 0 ? (
        <div className="flex flex-wrap items-start gap-5 md:ml-auto">
          {meta.map((m) => (
            <div key={m.rotulo} className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {m.rotulo}
              </p>
              <p className="truncate text-sm font-semibold tabular-nums text-foreground">
                {m.valor}
              </p>
            </div>
          ))}
        </div>
      ) : null}
      {actions ? (
        <div className="flex w-full flex-col gap-2 [&>*]:w-full md:w-auto md:flex-row md:items-center md:[&>*]:w-auto">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
