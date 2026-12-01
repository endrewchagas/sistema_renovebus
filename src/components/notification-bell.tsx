import { useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Notificacao {
  id: string;
  tipo: string;
  titulo: string;
  mensagem: string | null;
  link: string | null;
  lida: boolean;
  criado_em: string;
}

const TIPO_COR: Record<string, string> = {
  CHAMADO_ABERTO: "bg-status-solicitado",
  CHAMADO_CONCLUIDO: "bg-status-aprovado",
  CHAMADO_VENCIDO: "bg-status-reprovado",
  COMENTARIO: "bg-status-analise",
  APROVACAO_SOLICITADA: "bg-status-aguardando",
  APROVACAO_DECIDIDA: "bg-status-emitido",
};

export function NotificationBell() {
  const qc = useQueryClient();
  const navigate = useNavigate();

  const q = useQuery({
    queryKey: ["notificacoes"],
    queryFn: async (): Promise<Notificacao[]> => {
      const { data, error } = await supabase
        .from("notificacoes")
        .select("id,tipo,titulo,mensagem,link,lida,criado_em")
        .order("criado_em", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as Notificacao[];
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  const naoLidas = (q.data ?? []).filter((n) => !n.lida).length;

  const marcar = useMutation({
    mutationFn: async (ids: string[]) => {
      if (ids.length === 0) return;
      const { error } = await supabase
        .from("notificacoes")
        .update({ lida: true, lida_em: new Date().toISOString() })
        .in("id", ids);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notificacoes"] }),
  });

  function abrir(n: Notificacao) {
    if (!n.lida) marcar.mutate([n.id]);
    if (n.link) navigate({ to: n.link as never });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Notificações${naoLidas ? `: ${naoLidas} não lidas` : ""}`}
        className="relative flex h-11 w-11 items-center justify-center rounded-md text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Bell className="h-5 w-5" />
        {naoLidas > 0 && (
          <span className="absolute right-1 top-1 min-w-[20px] rounded-full bg-destructive px-1 text-[11px] font-bold leading-5 text-destructive-foreground">
            {naoLidas > 99 ? "99+" : naoLidas}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[340px] p-0 sm:w-[400px]">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <span className="text-sm font-semibold text-foreground">Notificações</span>
          <Button
            variant="ghost"
            size="sm"
            disabled={naoLidas === 0 || marcar.isPending}
            onClick={() =>
              marcar.mutate((q.data ?? []).filter((n) => !n.lida).map((n) => n.id))
            }
          >
            <CheckCheck className="mr-1 h-4 w-4" /> Marcar todas
          </Button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto">
          {q.isError && (
            <p className="px-3 py-6 text-center text-sm text-destructive">
              Não foi possível carregar as notificações.
            </p>
          )}
          {q.isLoading && !q.isError && (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">Carregando…</p>
          )}
          {!q.isLoading && !q.isError && (q.data?.length ?? 0) === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              Nenhuma notificação por aqui.
            </p>
          )}
          <ul className="divide-y divide-border">
            {(q.data ?? []).map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => abrir(n)}
                  className={cn(
                    "flex w-full gap-2 px-3 py-3 text-left",
                    !n.lida && "bg-accent/40",
                  )}
                >
                  <span
                    className={cn(
                      "mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full",
                      TIPO_COR[n.tipo] ?? "bg-primary",
                      n.lida && "opacity-30",
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">
                      {n.titulo}
                    </span>
                    {n.mensagem && (
                      <span className="block text-xs text-muted-foreground">{n.mensagem}</span>
                    )}
                    <span className="mt-0.5 block text-[11px] tabular-nums text-muted-foreground">
                      {formatDateTime(n.criado_em)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
