import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { toast } from "sonner";
import { useProfile } from "@/hooks/use-profile";

function fmt(d: string) {
  return new Date(d).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function ChamadoComentarios({ chamadoId }: { chamadoId: string }) {
  const { data: profile } = useProfile();
  const qc = useQueryClient();
  const [texto, setTexto] = useState("");
  const [busy, setBusy] = useState(false);

  const q = useQuery({
    queryKey: ["comentarios", chamadoId],
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("comentarios")
        .select("id,texto,criado_em,autor_id,autor:profiles!comentarios_autor_profiles_fkey(nome,nome_completo)")
        .eq("chamado_id", chamadoId)
        .order("criado_em", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  async function enviar() {
    const t = texto.trim();
    if (!t || !profile) return;
    setBusy(true);
    const { error } = await supabase.from("comentarios").insert({
      chamado_id: chamadoId,
      autor_id: profile.id,
      texto: t,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    setTexto("");
    qc.invalidateQueries({ queryKey: ["comentarios", chamadoId] });
  }

  return (
    <div className="space-y-4">
      <h3 className="text-base font-bold">Comentários</h3>
      <p className="text-xs text-muted-foreground">
        Use esta área no lugar de e-mails. Fica registrado e visível para todos com acesso ao chamado.
      </p>
      <ul className="space-y-3">
        {(q.data ?? []).map((c: any) => {
          const nome = c.autor?.nome_completo || c.autor?.nome || "Usuário";
          const initials = nome.split(" ").map((s: string) => s[0]).slice(0, 2).join("").toUpperCase();
          return (
            <li key={c.id} className="flex gap-3 rounded-lg border border-border bg-card p-3">
              <Avatar className="h-9 w-9">
                <AvatarFallback className="bg-primary text-primary-foreground text-xs font-bold">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-semibold">{nome}</span>
                  <span className="tabular text-xs text-muted-foreground">{fmt(c.criado_em)}</span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm text-foreground">{c.texto}</p>
              </div>
            </li>
          );
        })}
        {q.data && q.data.length === 0 && (
          <li className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
            Nenhum comentário ainda. Inicie a conversa abaixo.
          </li>
        )}
      </ul>
      <div className="space-y-2">
        <Textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Escreva um comentário para a equipe…"
          className="min-h-24"
        />
        <div className="flex justify-end">
          <Button onClick={enviar} disabled={busy || !texto.trim()}>
            {busy ? "Enviando…" : "Enviar comentário"}
          </Button>
        </div>
      </div>
    </div>
  );
}
