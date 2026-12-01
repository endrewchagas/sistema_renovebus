import { createFileRoute } from "@tanstack/react-router";
import { PainelGestaoComercial } from "@/components/paineis/gestao-comercial";

export const Route = createFileRoute("/_authenticated/gestao-comercial")({
  head: () => ({
    meta: [
      { title: "Gestão comercial — Workflow de Vendas" },
      { name: "description", content: "Acompanhamento do time comercial, descontos e aprovações pendentes." },
      { property: "og:title", content: "Gestão comercial" },
      { property: "og:description", content: "Tela de trabalho do gerente comercial." },
    ],
  }),
  component: PainelGestaoComercial,
});
