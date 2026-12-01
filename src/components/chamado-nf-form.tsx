import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { AlertCircle, CalendarClock, CheckCircle2, Upload } from "lucide-react";
import { useProfile } from "@/hooks/use-profile";
import { podeEditar } from "@/lib/perfis";
import { formatBRL, formatDate } from "@/lib/format";
import { uploadComprovante } from "@/lib/comprovantes";
import { AnexoVisualizador } from "@/components/anexo-visualizador";
import { invalidarProcesso } from "@/lib/invalidar";

const GATE = [
  { tipo: "DOCUMENTACAO", label: "Documentação do veículo" },
  { tipo: "MULTAS_DEBITOS", label: "Multas e débitos do veículo" },
  { tipo: "PREPARACAO", label: "Preparação do veículo" },
  { tipo: "FINANCEIRO", label: "Financeiro da oportunidade" },
  { tipo: "CONTRATO", label: "Contrato da oportunidade" },
] as const;

function hoje(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function ChamadoNfForm({ chamadoId, concluido }: { chamadoId: string; concluido: boolean }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: profile } = useProfile();
  const editavel = podeEditar(profile?.perfil, "comercial") && !concluido;
  const uid = useId();
  const [busy, setBusy] = useState(false);
  const [comentario, setComentario] = useState("");
  const [motivoReagenda, setMotivoReagenda] = useState("");
  const [motivoNaoRealizada, setMotivoNaoRealizada] = useState("");

  const [form, setForm] = useState<Record<string, string> | null>(null);
  const [numero, setNumero] = useState("");
  const [serie, setSerie] = useState("");
  const [arquivo, setArquivo] = useState<string | null>(null);

  const base = useQuery({
    queryKey: ["chamado", chamadoId, "nf"],
    queryFn: async () => {
      const { data: ch } = await supabase
        .from("chamados")
        .select("id,codigo,veiculo_id,oportunidade_id")
        .eq("id", chamadoId)
        .maybeSingle();

      const { data: info } = await supabase
        .from("chamado_nf_info" as never)
        .select("*")
        .eq("chamado_id", chamadoId)
        .maybeSingle();

      let veiculo: any = null;
      if (ch?.veiculo_id) {
        const { data } = await supabase
          .from("veiculos")
          .select("id,prefixo,prefixo_frota,placa,renavam,modelo,status_veiculo")
          .eq("id", ch.veiculo_id)
          .maybeSingle();
        veiculo = data;
      }

      let cliente: string | null = null;
      if (ch?.oportunidade_id) {
        const { data } = await supabase
          .from("oportunidades")
          .select("cliente_nome")
          .eq("id", ch.oportunidade_id)
          .maybeSingle();
        cliente = (data as any)?.cliente_nome ?? null;
      }

      const concluidos = new Set<string>();
      if (ch?.veiculo_id) {
        const { data: cv } = await supabase
          .from("chamados")
          .select("tipo")
          .eq("veiculo_id", ch.veiculo_id)
          .eq("status", "CONCLUIDO");
        (cv ?? []).forEach((r: any) => concluidos.add(r.tipo));
      }
      if (ch?.oportunidade_id) {
        const { data: co } = await supabase
          .from("chamados")
          .select("tipo")
          .eq("oportunidade_id", ch.oportunidade_id)
          .eq("status", "CONCLUIDO");
        (co ?? []).forEach((r: any) => concluidos.add(r.tipo));
      }

      return { chamado: ch, info: info as any, veiculo, cliente, concluidos: [...concluidos] };
    },
  });

  const info = base.data?.info ?? null;
  const veiculo = base.data?.veiculo ?? null;
  const concluidos = new Set(base.data?.concluidos ?? []);
  const pendentesGate = GATE.filter((g) => !concluidos.has(g.tipo));

  if (!info) {
    return (
      <Card className="p-4">
        <p className="text-sm text-muted-foreground">Dados da nota fiscal não encontrados para este chamado.</p>
      </Card>
    );
  }

  const agendado = !!info.data_entrega_agendada;
  const notaEmitida = !!info.arquivo_nf_url || !!info.numero_nf;
  const noDia = agendado && info.data_entrega_agendada === hoje();
  const nfHabilitada = editavel && agendado && noDia && !notaEmitida;

  const campos = form ?? {
    data: info.data_entrega_agendada ?? "",
    hora: info.hora_entrega_agendada?.slice(0, 5) ?? "",
    local: info.local_entrega ?? "",
    nome: info.recebedor_nome ?? "",
    cpf: info.recebedor_cpf ?? "",
    confirmacao: info.confirmacao_cliente ?? "",
  };
  const set = (k: string, v: string) => setForm({ ...campos, [k]: v });

  const arquivoAtual = arquivo ?? info.arquivo_nf_url ?? null;

  const refresh = () =>
    Promise.all([qc.invalidateQueries({ queryKey: ["chamado", chamadoId] }), invalidarProcesso(qc)]);

  async function confirmarAgendamento() {
    setBusy(true);
    const { error } = await supabase.rpc("agendar_entrega_nf" as never, {
      p_chamado: chamadoId,
      p_data: campos.data || null,
      p_hora: campos.hora || null,
      p_local: campos.local || null,
      p_recebedor_nome: campos.nome || null,
      p_recebedor_cpf: campos.cpf || null,
      p_confirmacao: campos.confirmacao || null,
      p_motivo: motivoReagenda || null,
    } as never);
    setBusy(false);
    if (error) return toast.error(error.message);
    setMotivoReagenda("");
    setForm(null);
    toast.success(agendado ? "Entrega reagendada." : "Entrega agendada. Veículo em ENTREGA AGENDADA.");
    await refresh();
  }

  async function anexarNota(file: File) {
    if (!profile) return;
    setBusy(true);
    try {
      const path = await uploadComprovante(file, profile.id, chamadoId, "NOTA_FISCAL");
      setArquivo(path);
      toast.success("Arquivo da nota anexado.");
    } catch (e: any) {
      toast.error(e.message ?? "Falha no upload.");
    } finally {
      setBusy(false);
    }
  }

  async function registrarNota() {
    if (!arquivoAtual) return toast.error("Anexe o arquivo da nota fiscal (PDF ou XML).");
    if (!numero.trim() || !serie.trim()) return toast.error("Informe número e série da nota fiscal.");
    setBusy(true);
    const { data, error } = await supabase.rpc("registrar_nota_fiscal" as never, {
      p_chamado: chamadoId,
      p_numero: numero.trim(),
      p_serie: serie.trim(),
      p_arquivo: arquivoAtual,
      p_comentario: comentario || null,
    } as never);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Nota fiscal registrada. Entrega aberta.");
    await refresh();
    if (data) navigate({ to: "/chamados/$id" as never, params: { id: data as string } as never });
  }

  async function entregaNaoRealizada() {
    if (!motivoNaoRealizada.trim()) return toast.error("Informe o motivo.");
    setBusy(true);
    const { error } = await supabase.rpc("registrar_entrega_nao_realizada" as never, {
      p_chamado: chamadoId,
      p_motivo: motivoNaoRealizada.trim(),
    } as never);
    setBusy(false);
    if (error) return toast.error(error.message);
    setMotivoNaoRealizada("");
    toast.success("Entrega não realizada registrada. Veículo pronto para novo agendamento.");
    await refresh();
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <h3 className="text-base font-bold">Liberação para faturamento</h3>
        <ul className="grid gap-2 sm:grid-cols-2">
          {GATE.map((g) => {
            const ok = concluidos.has(g.tipo);
            return (
              <li key={g.tipo} className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm">
                {ok ? (
                  <CheckCircle2 className="h-4 w-4 text-status-concluido-foreground" aria-hidden />
                ) : (
                  <AlertCircle className="h-4 w-4 text-status-aguardando" aria-hidden />
                )}
                <span className={ok ? "font-semibold" : "text-muted-foreground"}>{g.label}</span>
              </li>
            );
          })}
        </ul>
        {pendentesGate.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Etapas pendentes: {pendentesGate.map((g) => g.label).join(", ")}.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-3">
          <Leitura label="Veículo" valor={veiculo?.prefixo_frota || veiculo?.prefixo || "—"} />
          <Leitura label="Placa" valor={veiculo?.placa || "—"} />
          <Leitura label="Compradora" valor={base.data?.cliente ?? "—"} />
        </div>
      </Card>

      {/* MOMENTO 1 */}
      <Card className="space-y-3 p-4">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-4 w-4" aria-hidden />
          <h3 className="text-base font-bold">1. Agendamento da entrega</h3>
        </div>
        {agendado && (
          <p className="text-sm">
            Entrega agendada para <strong>{formatDate(info.data_entrega_agendada)}</strong> às{" "}
            <strong>{info.hora_entrega_agendada?.slice(0, 5)}</strong>.
          </p>
        )}
        {notaEmitida && (
          <p className="text-xs text-muted-foreground">
            Nota fiscal já emitida — o reagendamento está bloqueado. Use “Registrar entrega não realizada”.
          </p>
        )}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label htmlFor={`${uid}-data-entrega`} className="text-xs">Data da entrega</Label>
            <Input
              id={`${uid}-data-entrega`}
              className="h-11"
              type="date"
              value={campos.data}
              disabled={!editavel || notaEmitida}
              onChange={(e) => set("data", e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-hora`} className="text-xs">Hora</Label>
            <Input
              id={`${uid}-hora`}
              className="h-11"
              type="time"
              value={campos.hora}
              disabled={!editavel || notaEmitida}
              onChange={(e) => set("hora", e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor={`${uid}-local-entrega`} className="text-xs">Local da entrega</Label>
            <Input
              id={`${uid}-local-entrega`}
              className="h-11"
              value={campos.local}
              disabled={!editavel || notaEmitida}
              onChange={(e) => set("local", e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-recebedor-nome`} className="text-xs">Recebedor — nome</Label>
            <Input
              id={`${uid}-recebedor-nome`}
              className="h-11"
              value={campos.nome}
              disabled={!editavel || notaEmitida}
              onChange={(e) => set("nome", e.target.value)}
            />
          </div>
          <div>
            <p className="mb-1 text-[11px] leading-snug text-muted-foreground">
              O nome e o CPF do recebedor são coletados apenas como comprovação da entrega
              (art. 7º, VI e IX da Lei 13.709/2018) e ficam restritos às áreas Comercial,
              Financeiro e Documentação.
            </p>
            <Label htmlFor={`${uid}-recebedor-cpf`} className="text-xs">Recebedor — CPF</Label>
            <Input
              id={`${uid}-recebedor-cpf`}
              className="h-11"
              inputMode="numeric"
              value={campos.cpf}
              disabled={!editavel || notaEmitida}
              onChange={(e) => set("cpf", e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor={`${uid}-confirmacao`} className="text-xs">Como o cliente confirmou</Label>
            <Input
              id={`${uid}-confirmacao`}
              className="h-11"
              placeholder="E-mail, WhatsApp, telefone…"
              value={campos.confirmacao}
              disabled={!editavel || notaEmitida}
              onChange={(e) => set("confirmacao", e.target.value)}
            />
          </div>
        </div>

        {editavel && !notaEmitida && agendado && (
          <div>
            <Label htmlFor={`${uid}-motivo-reagendamento`} className="text-xs">Motivo do reagendamento</Label>
            <Textarea id={`${uid}-motivo-reagendamento`} rows={2} value={motivoReagenda} onChange={(e) => setMotivoReagenda(e.target.value)} />
          </div>
        )}

        {editavel && !notaEmitida && (
          <Button className="h-12 w-full sm:w-auto" disabled={busy} onClick={confirmarAgendamento}>
            {busy ? "Salvando…" : agendado ? "Reagendar entrega" : "Confirmar agendamento"}
          </Button>
        )}
      </Card>

      {/* MOMENTO 2 */}
      <Card className="space-y-3 p-4">
        <h3 className="text-base font-bold">2. Nota fiscal</h3>
        {!agendado && (
          <p className="text-sm text-muted-foreground">Disponível na data da entrega — confirme o agendamento primeiro.</p>
        )}
        {agendado && !noDia && !notaEmitida && (
          <p className="text-sm text-muted-foreground">
            Disponível na data da entrega. A nota fiscal deve ser emitida no dia da entrega, em{" "}
            {formatDate(info.data_entrega_agendada)}.
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label htmlFor={`${uid}-numero-nf`} className="text-xs">Número</Label>
            <Input
              id={`${uid}-numero-nf`}
              className="h-11"
              value={notaEmitida ? (info.numero_nf ?? "") : numero}
              disabled={!nfHabilitada}
              onChange={(e) => setNumero(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-serie-nf`} className="text-xs">Série</Label>
            <Input
              id={`${uid}-serie-nf`}
              className="h-11"
              value={notaEmitida ? (info.serie_nf ?? "") : serie}
              disabled={!nfHabilitada}
              onChange={(e) => setSerie(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-data-emissao`} className="text-xs">Data de emissão</Label>
            <Input id={`${uid}-data-emissao`} className="h-11" type="date" value={info.data_emissao_nf ?? hoje()} disabled readOnly />
          </div>
          <div>
            <Label htmlFor={`${uid}-valor-nf`} className="text-xs">Valor</Label>
            <Input id={`${uid}-valor-nf`} className="h-11 tabular-nums" value={formatBRL(Number(info.valor_nf ?? 0))} disabled readOnly />
            <p className="mt-1 text-xs text-muted-foreground">Valor do veículo na oportunidade.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label
            className={`inline-flex h-12 items-center gap-2 rounded-md border border-input px-3 text-sm font-semibold ${
              nfHabilitada ? "cursor-pointer" : "opacity-60"
            }`}
          >
            <Upload className="h-4 w-4" />
            <span>{arquivoAtual ? "Substituir arquivo da nota" : "Anexar nota (PDF ou XML)"}</span>
            <input
              type="file"
              accept="application/pdf,text/xml,application/xml,.xml"
              className="hidden"
              disabled={!nfHabilitada || busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) anexarNota(f);
              }}
            />
          </label>
          {arquivoAtual ? (
            <AnexoVisualizador caminho={arquivoAtual} legenda="Nota fiscal" />
          ) : (
            <span className="text-xs text-muted-foreground">Nota fiscal ainda não anexada.</span>
          )}
        </div>

        {nfHabilitada && (
          <div className="space-y-2 border-t border-border pt-4">
            <Label htmlFor="obs-nf">Observações da conclusão</Label>
            <Textarea id="obs-nf" rows={3} value={comentario} onChange={(e) => setComentario(e.target.value)} />
            <Button className="h-12 w-full sm:w-auto" disabled={busy} onClick={registrarNota}>
              {busy ? "Registrando…" : "Registrar nota fiscal e concluir"}
            </Button>
          </div>
        )}
        {concluido && <p className="text-sm text-muted-foreground">Nota fiscal emitida e etapa concluída.</p>}
      </Card>

      {/* EXCEÇÃO CONTROLADA */}
      {podeEditar(profile?.perfil, "comercial") && notaEmitida && (
        <Card className="space-y-3 p-4">
          <h3 className="text-base font-bold">Entrega não realizada na data agendada</h3>
          <p className="text-xs text-muted-foreground">
            A nota emitida é mantida no histórico. O veículo volta para “Pronto para entrega” e permite novo agendamento.
          </p>
          <div>
            <Label htmlFor={`${uid}-motivo-nao-realizada`} className="text-xs">Motivo</Label>
            <Textarea id={`${uid}-motivo-nao-realizada`} rows={2} value={motivoNaoRealizada} onChange={(e) => setMotivoNaoRealizada(e.target.value)} />
          </div>
          <Button variant="outline" className="h-12 w-full sm:w-auto" disabled={busy} onClick={entregaNaoRealizada}>
            Registrar entrega não realizada
          </Button>
        </Card>
      )}
    </div>
  );
}

function Leitura({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <div className="text-xs uppercase text-muted-foreground">{label}</div>
      <div className="text-base font-bold">{valor}</div>
    </div>
  );
}
