import { createFileRoute, redirect } from "@tanstack/react-router";
import { AREA_FILA, rotaInicial } from "@/lib/acessos";
import type { Perfil } from "@/lib/perfis";

// Rota consolidada: a fila operacional vive em /minha-fila/$area.
export const Route = createFileRoute("/_authenticated/fila")({
  beforeLoad: ({ context }) => {
    const perfil = (context as { profile?: { perfil?: Perfil } }).profile?.perfil;
    const area = Object.entries(AREA_FILA).find(([, p]) => p === perfil)?.[0];
    if (area) {
      throw redirect({ to: "/minha-fila/$area", params: { area }, replace: true });
    }
    throw redirect({ to: rotaInicial(perfil), replace: true });
  },
});
