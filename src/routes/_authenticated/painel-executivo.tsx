import { createFileRoute } from "@tanstack/react-router";
import { PainelExecutivo } from "@/components/paineis/executivo";

export const Route = createFileRoute("/_authenticated/painel-executivo")({
  head: () => ({
    meta: [
      { title: "Painel executivo — Workflow de Vendas" },
      { name: "description", content: "Indicadores de ciclo, aderência de prazo, ticket médio e gargalos da operação." },
      { property: "og:title", content: "Painel executivo" },
      { property: "og:description", content: "Visão de diretoria sobre a venda de veículos desativados." },
    ],
  }),
  component: PainelExecutivo,
});
