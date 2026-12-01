import { createFileRoute } from "@tanstack/react-router";
import { PainelFilaArea } from "@/components/paineis/fila-area";

export const Route = createFileRoute("/_authenticated/minha-fila/$area")({
  head: () => ({
    meta: [
      { title: "Minha fila — Workflow de Vendas" },
      { name: "description", content: "Chamados e veículos aguardando ação da sua área." },
      { property: "og:title", content: "Minha fila de trabalho" },
      { property: "og:description", content: "Fila operacional por área." },
    ],
  }),
  component: PainelFilaArea,
});
