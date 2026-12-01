import { createFileRoute, redirect } from "@tanstack/react-router";

// Rota consolidada: a fila da manutenção vive em /minha-fila/manutencao.
export const Route = createFileRoute("/_authenticated/manutencao/painel")({
  beforeLoad: () => {
    throw redirect({ to: "/minha-fila/$area", params: { area: "manutencao" }, replace: true });
  },
});
