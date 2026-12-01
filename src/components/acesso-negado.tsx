import { Link } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PERFIL_LABEL, type Perfil } from "@/lib/perfis";
import { perfisDaRota, rotaInicial } from "@/lib/acessos";

interface Props {
  perfil: Perfil;
  pathname: string;
}

export function AcessoNegado({ perfil, pathname }: Props) {
  const exigidos = perfisDaRota(pathname) ?? [];
  const destino = rotaInicial(perfil);

  return (
    <div className="mx-auto max-w-2xl py-10">
      <Card className="space-y-4 p-6">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <ShieldAlert className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-bold text-foreground">Acesso negado</h1>
            <p className="text-sm text-muted-foreground">
              Você está no sistema como <strong>{PERFIL_LABEL[perfil]}</strong>.
            </p>
          </div>
        </div>

        <p className="text-base text-foreground">
          A tela <code className="rounded bg-muted px-1.5 py-0.5 text-sm">{pathname}</code> não faz
          parte do seu trabalho.
        </p>

        {exigidos.length > 0 && (
          <p className="text-base text-muted-foreground">
            Ela é liberada apenas para:{" "}
            <strong className="text-foreground">
              {exigidos.map((p) => PERFIL_LABEL[p]).join(", ")}
            </strong>
            . Se você precisa desse acesso, peça ao administrador para revisar o seu perfil.
          </p>
        )}

        <Button asChild className="min-h-12 w-full sm:w-auto">
          <Link to={destino as never}>Voltar para a minha tela inicial</Link>
        </Button>
      </Card>
    </div>
  );
}
