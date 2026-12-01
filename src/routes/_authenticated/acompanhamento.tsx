import { createFileRoute } from "@tanstack/react-router";
import { PainelAcompanhamento } from "@/components/paineis/acompanhamento-consulta";

export const Route = createFileRoute("/_authenticated/acompanhamento")({
  head: () => ({
    meta: [
      { title: "Acompanhamento — Workflow de Vendas" },
      { name: "description", content: "Situação de cada veículo nas nove etapas do processo de venda." },
      { property: "og:title", content: "Acompanhamento da carteira" },
      { property: "og:description", content: "Consulta da posição de cada veículo e chamado." },
    ],
  }),
  component: PainelAcompanhamento,
});
