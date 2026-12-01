import { createFileRoute } from "@tanstack/react-router";
import { PainelCarteira } from "@/components/paineis/carteira";

export const Route = createFileRoute("/_authenticated/minha-carteira")({
  head: () => ({
    meta: [
      { title: "Minha carteira — Workflow de Vendas" },
      { name: "description", content: "Veículos, clientes e oportunidades sob a sua responsabilidade." },
      { property: "og:title", content: "Minha carteira" },
      { property: "og:description", content: "Tela de trabalho do vendedor: carteira e ações pendentes." },
    ],
  }),
  component: PainelCarteira,
});
