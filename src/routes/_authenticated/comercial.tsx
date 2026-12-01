import { createFileRoute, redirect } from "@tanstack/react-router";

// Rota consolidada: o painel comercial vive em /minha-carteira.
export const Route = createFileRoute("/_authenticated/comercial")({
  beforeLoad: () => {
    throw redirect({ to: "/minha-carteira", replace: true });
  },
});
