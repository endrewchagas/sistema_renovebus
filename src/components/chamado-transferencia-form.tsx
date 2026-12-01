import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ShieldCheck } from "lucide-react";
import { useProfile } from "@/hooks/use-profile";
import { formatDate } from "@/lib/format";
import { uploadComprovante } from "@/lib/comprovantes";
import { AnexoVisualizador } from "@/components/anexo-visualizador";
import { EntradaArquivo } from "@/components/entrada-arquivo";
import { comprimirImagem } from "@/lib/comprimir-imagem";
import {
  MARCOS,
  MARCO_DESCRICAO,
  SEMAFORO_PRAZO_CLASSE,
  SITUACAO_TRANSFERENCIA_LABEL,
  SITUACOES_TRANSFERENCIA,
  diasRestantes,
  semaforoPrazo,
  textoDiasRestantes,
} from "@/lib/transferencia";
import { invalidarProcesso } from "@/lib/invalidar";

/** Etapa 10 — transferência de propriedade e pesquisa de satisfação. */
export function ChamadoTransferenciaForm({
  chamadoId,
  concluido,
}: {
  chamadoId: string;
  concluido: boolean;
}) {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const [busy, setBusy] = useState(false);

  const editavel =
    !concluido &&
    (profile?.perfil === "comercial" ||
      profile?.perfil === "gerente_comercial" ||
      profile?.perfil === "administrador");

  const info = useQuery({
    queryKey: ["chamado", chamadoId, "transferencia"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chamado_transferencia_info")
        .select(
          "chamado_id,veiculo_id,oportunidade_id,data_entrega,prazo_limite,situacao,data_transferencia,evidencia_url,responsavel_transferencia,observacoes,nps_enviado_em,nps_nota,nps_comentario",
        )
        .eq("chamado_id", chamadoId)
        .maybeSingle();
      if (error) throw error;
      return data ?? null;
    },
  });

  const alertas = useQuery({
    queryKey: ["chamado", chamadoId, "transferencia-alertas"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transferencia_alertas")
        .select("id,marco,data_prevista,enviado_em,destinatarios")
        .eq("chamado_id", chamadoId);
      if (error) throw error;
      return data ?? [];
    },
  });

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: ["chamado", chamadoId] }), invalidarProcesso(qc)]);

  async function patch(values: Record<string, unknown>) {
    const { error } = await supabase
      .from("chamado_transferencia_info")
      .update(values as never)
      .eq("chamado_id", chamadoId);
    if (error) return toast.error(error.message);
    refresh();
  }

  async function enviarEvidencia(bruto: File) {
    if (!profile?.id) return;
    setBusy(true);
    try {
      const file = await comprimirImagem(bruto);
      const path = await uploadComprovante(file, profile.id, chamadoId, "EVIDENCIA_TRANSFERENCIA");
      await patch({ evidencia_url: path });
      toast.success("Evidência anexada.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha no upload.");
    } finally {
      setBusy(false);
    }
  }

  async function concluir() {
    const d = info.data;
    if (!d) return;
    setBusy(true);
    const { error } = await supabase.rpc("concluir_transferencia" as never, {
      p_chamado: chamadoId,
      p_data: d.data_transferencia,
      p_evidencia: d.evidencia_url,
    } as never);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Transferência concluída e pesquisa de satisfação registrada.");
    refresh();
  }

  const d = info.data;
  if (info.isLoading) {
    return <Card className="p-4 text-sm text-muted-foreground">Carregando transferência…</Card>;
  }
  if (!d) {
    return (
      <Card className="p-4 text-sm text-muted-foreground">
        Este chamado ainda não tem o acompanhamento de transferência registrado.
      </Card>
    );
  }

  const dias = diasRestantes(d.prazo_limite);
  const sem = semaforoPrazo(dias);
  const alertasPorMarco = new Map((alertas.data ?? []).map((a: any) => [a.marco, a]));

  return (
    <div className="space-y-4">
      {/* Bloco 1 — Marco inicial */}
      <Card className="p-4">
        <h3 className="text-base font-bold">Marco inicial</h3>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Campo label="Data da entrega" valor={formatDate(d.data_entrega)} />
          <div>
            <div className="text-xs font-bold uppercase text-muted-foreground">Prazo limite</div>
            <div className="mt-0.5 text-2xl font-black tabular-nums">
              {formatDate(d.prazo_limite)}
            </div>
            <div className="text-xs text-muted-foreground">30 dias após a entrega (prazo legal)</div>
          </div>
          <div>
            <div className="text-xs font-bold uppercase text-muted-foreground">Dias restantes</div>
            <span
              className={`mt-1 inline-flex rounded-md px-2.5 py-1 text-sm font-bold ${SEMAFORO_PRAZO_CLASSE[sem]}`}
            >
              {textoDiasRestantes(dias)}
            </span>
          </div>
          <Campo label="Comprador" valor={d.responsavel_transferencia || "—"} />
        </div>
      </Card>

      {/* Bloco 2 — Situação */}
      <Card className="space-y-3 p-4">
        <h3 className="text-base font-bold">Situação da transferência</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="situacao">Situação</Label>
            <select
              id="situacao"
              className="h-12 w-full rounded-md border border-input bg-background px-3 text-base"
              value={d.situacao}
              disabled={!editavel}
              onChange={(e) => patch({ situacao: e.target.value })}
            >
              {SITUACOES_TRANSFERENCIA.map((s) => (
                <option key={s} value={s}>
                  {SITUACAO_TRANSFERENCIA_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="data-transf">Data da transferência</Label>
            <Input
              id="data-transf"
              type="date"
              className="h-12"
              disabled={!editavel}
              defaultValue={d.data_transferencia ?? ""}
              onBlur={(e) => patch({ data_transferencia: e.target.value || null })}
            />
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-muted-foreground">Evidência (consulta do DETRAN ou comprovante)</span>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            {d.evidencia_url ? (
              <AnexoVisualizador caminho={d.evidencia_url} legenda="Evidência" />
            ) : (
              <span className="text-sm text-muted-foreground">Nenhuma evidência anexada.</span>
            )}
            {editavel && (
              <EntradaArquivo
                accept="image/*,application/pdf"
                desabilitado={busy}
                rotuloArquivo={busy ? "Enviando…" : "Anexar evidência"}
                rotuloCamera="Fotografar evidência"
                onArquivos={(f) => {
                  const a = Array.from(f)[0];
                  if (a) void enviarEvidencia(a);
                }}
              />
            )}
          </div>
        </div>

        <div>
          <Label htmlFor="obs-transf">Observação</Label>
          <Textarea
            id="obs-transf"
            className="min-h-24 text-base"
            disabled={!editavel}
            defaultValue={d.observacoes ?? ""}
            onBlur={(e) => patch({ observacoes: e.target.value || null })}
          />
        </div>

        {editavel && (
          <Button className="h-12 w-full sm:w-auto" disabled={busy} onClick={concluir}>
            <ShieldCheck className="mr-2 h-5 w-5" aria-hidden />
            Concluir transferência
          </Button>
        )}
        {editavel && !d.evidencia_url && (
          <p className="text-sm font-medium text-status-aguardando">
            A conclusão exige a evidência anexada.
          </p>
        )}
      </Card>

      {/* Bloco 3 — Régua de alertas */}
      <Card className="p-4">
        <h3 className="text-base font-bold">Régua de alertas</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                <th className="py-2 pr-3">Marco</th>
                <th className="py-2 pr-3">Data</th>
                <th className="py-2 pr-3">Situação</th>
                <th className="py-2">Destinatário</th>
              </tr>
            </thead>
            <tbody>
              {MARCOS.map((m) => {
                const a: any = alertasPorMarco.get(m);
                const situacao = !a
                  ? "Não agendado"
                  : a.enviado_em
                    ? `Enviado em ${formatDate(a.enviado_em)}`
                    : new Date(`${a.data_prevista}T00:00:00`) <= new Date()
                      ? "Não enviado"
                      : "Agendado";
                return (
                  <tr key={m} className="border-b border-border/60">
                    <td className="py-3 pr-3">
                      <div className="font-bold">{m}</div>
                      <div className="text-xs text-muted-foreground">{MARCO_DESCRICAO[m]}</div>
                    </td>
                    <td className="py-3 pr-3 tabular-nums">
                      {a ? formatDate(a.data_prevista) : "—"}
                    </td>
                    <td className="py-3 pr-3">{situacao}</td>
                    <td className="py-3 text-muted-foreground">{a?.destinatarios ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Bloco 4 — NPS */}
      <Card className="space-y-3 p-4">
        <h3 className="text-base font-bold">Pesquisa de satisfação</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Campo
            label="Disparo"
            valor={d.nps_enviado_em ? "Enviada" : "Aguardando conclusão da transferência"}
          />
          <Campo label="Data de envio" valor={d.nps_enviado_em ? formatDate(d.nps_enviado_em) : "—"} />
          <div>
            <Label htmlFor="nps-nota">Nota (0 a 10)</Label>
            <Input
              id="nps-nota"
              type="number"
              min={0}
              max={10}
              className="h-12"
              disabled={!editavel && !d.nps_enviado_em}
              defaultValue={d.nps_nota ?? ""}
              onBlur={(e) =>
                patch({ nps_nota: e.target.value === "" ? null : Number(e.target.value) })
              }
            />
          </div>
        </div>
        <div>
          <Label htmlFor="nps-com">Comentário do comprador</Label>
          <Textarea
            id="nps-com"
            className="min-h-24 text-base"
            disabled={!editavel && !d.nps_enviado_em}
            defaultValue={d.nps_comentario ?? ""}
            onBlur={(e) => patch({ nps_comentario: e.target.value || null })}
          />
        </div>
      </Card>
    </div>
  );
}

function Campo({ label, valor }: { label: string; valor: string }) {
  return (
    <div>
      <div className="text-xs font-bold uppercase text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-sm font-semibold">{valor}</div>
    </div>
  );
}
