import { useEffect } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Eye, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PERFIL_LABEL, type Perfil } from "@/lib/perfis";
import { TODOS_PERFIS, rotaInicial } from "@/lib/acessos";
import {
  definirPerfilSimulado,
  instalarBloqueioDeEscrita,
  registrarAvisoBloqueio,
  usePerfilSimulado,
} from "@/lib/modo-visualizacao";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const DESLIGADO = "__real__";

async function auditar(
  adminId: string,
  acao: "ENTROU_MODO_VISUALIZACAO" | "SAIU_MODO_VISUALIZACAO",
  antes: Perfil | null,
  depois: Perfil | null,
) {
  try {
    await supabase.rpc("auditar", {
      _ent_tipo: "modo_visualizacao",
      _ent_id: adminId,
      _acao: acao,
      _campo: "perfil_simulado",
      _antes: antes ? PERFIL_LABEL[antes] : "",
      _depois: depois ? PERFIL_LABEL[depois] : "",

    });
  } catch {
    /* auditoria indisponível não deve travar a conferência */
  }
}

/** Seletor no cabeçalho. Renderizado apenas para o administrador real. */
export function SeletorModoVisualizacao({
  adminId,
  perfilReal,
}: {
  adminId: string;
  perfilReal: Perfil;
}) {
  const simulado = usePerfilSimulado();
  const trocar = useTrocaDeModo(adminId);
  if (perfilReal !== "administrador") return null;

  return (
    <Select
      value={simulado ?? DESLIGADO}
      onValueChange={(v) => trocar(v === DESLIGADO ? null : (v as Perfil))}
    >
      <SelectTrigger
        aria-label="Visualizar o sistema como outro perfil"
        className="h-10 w-full text-sm sm:w-[190px]"
      >
        <Eye className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={DESLIGADO}>Ver como: Administrador</SelectItem>
        {TODOS_PERFIS.filter((p) => p !== "administrador").map((p) => (
          <SelectItem key={p} value={p}>
            Ver como: {PERFIL_LABEL[p]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** Faixa vermelha fixa, sempre visível enquanto o modo estiver ativo. */
export function FaixaModoVisualizacao({ adminId }: { adminId: string }) {
  const simulado = usePerfilSimulado();
  const trocar = useTrocaDeModo(adminId);

  useEffect(() => {
    instalarBloqueioDeEscrita();
    registrarAvisoBloqueio(() =>
      toast.error("Modo de visualização: ações de escrita estão bloqueadas."),
    );
  }, []);

  if (!simulado) return null;

  return (
    <div
      role="alert"
      className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-destructive px-4 py-2 text-center text-sm font-semibold text-destructive-foreground"
    >
      <span>
        Você está vendo o sistema como {PERFIL_LABEL[simulado]}. As permissões reais continuam
        sendo as de Administrador.
      </span>
      <button
        type="button"
        onClick={() => trocar(null)}
        className="inline-flex min-h-9 items-center gap-1 rounded-md border border-destructive-foreground/40 px-3 text-sm font-bold"
      >
        <X className="h-4 w-4" /> Sair do modo
      </button>
    </div>
  );
}

function useTrocaDeModo(adminId: string) {
  const simulado = usePerfilSimulado();
  const navigate = useNavigate();
  const router = useRouter();
  const qc = useQueryClient();

  return async (destino: Perfil | null) => {
    if (destino === (simulado ?? null)) return;
    if (destino) {
      // Auditoria antes de ligar: com o modo ativo, gravações ficam bloqueadas.
      await auditar(adminId, "ENTROU_MODO_VISUALIZACAO", simulado ?? null, destino);
      definirPerfilSimulado(destino);
    } else {
      definirPerfilSimulado(null);
      await auditar(adminId, "SAIU_MODO_VISUALIZACAO", simulado ?? null, null);
    }
    await qc.invalidateQueries({ queryKey: ["profile"] });
    await router.invalidate();
    navigate({ to: rotaInicial(destino ?? "administrador") as never, replace: true });
  };
}
