import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertCircle } from "lucide-react";
import { useProfile } from "@/hooks/use-profile";
import { podeEditar } from "@/lib/perfis";
import { formatDate } from "@/lib/format";
import { uploadComprovante } from "@/lib/comprovantes";
import { AnexoVisualizador } from "@/components/anexo-visualizador";
import { EntradaArquivo } from "@/components/entrada-arquivo";
import { comprimirImagem } from "@/lib/comprimir-imagem";
import { invalidarProcesso } from "@/lib/invalidar";

const ORIGEM_LABEL: Record<string, string> = {
  PREPARACAO: "Preparação",
  ACESSORIO: "Acessórios",
  DOCUMENTACAO: "Documentação",
  DEBITOS: "Débitos",
  FISCAL: "Fiscal",
  GERAL: "Geral",
};

interface ChecklistItem {
  id: string;
  origem: string;
  descricao: string;
  conferido: boolean;
  divergencia: string | null;
  foto_url: string | null;
  ordem: number;
}

export function ChamadoEntregaForm({ chamadoId, concluido }: { chamadoId: string; concluido: boolean }) {
  const uid = useId();
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const editavel = podeEditar(profile?.perfil, "comercial") && !concluido;
  const [busy, setBusy] = useState(false);
  const [aceite, setAceite] = useState(false);

  const base = useQuery({
    queryKey: ["chamado", chamadoId, "entrega"],
    queryFn: async () => {
      const { data: ch } = await supabase
        .from("chamados")
        .select("id,codigo,veiculo_id,oportunidade_id")
        .eq("id", chamadoId)
        .maybeSingle();

      const { data: info } = await supabase
        .from("chamado_entrega_info" as never)
        .select("*")
        .eq("chamado_id", chamadoId)
        .maybeSingle();

      let veiculo: any = null;
      if (ch?.veiculo_id) {
        const { data } = await supabase
          .from("veiculos")
          .select("id,prefixo,prefixo_frota,placa,modelo,quilometragem")
          .eq("id", ch.veiculo_id)
          .maybeSingle();
        veiculo = data;
      }

      let nf: any = null;
      if (ch?.veiculo_id) {
        const { data } = await supabase
          .from("chamado_nf_info" as never)
          .select("*")
          .eq("veiculo_id", ch.veiculo_id)
          .order("updated_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        nf = data;
      }

      return { chamado: ch, info: info as any, veiculo, nf };
    },
  });

  const checklist = useQuery({
    queryKey: ["chamado", chamadoId, "entrega-checklist"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("entrega_checklist_itens" as never)
        .select("id,origem,descricao,conferido,divergencia,foto_url,ordem")
        .eq("chamado_id", chamadoId)
        .order("ordem", { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as ChecklistItem[];
    },
  });

  const info = base.data?.info ?? null;
  const veiculo = base.data?.veiculo ?? null;
  const nf = base.data?.nf ?? null;
  const itens = checklist.data ?? [];

  const [recebedorNome, setRecebedorNome] = useState<string | null>(null);
  const [recebedorCpf, setRecebedorCpf] = useState<string | null>(null);
  const [km, setKm] = useState<string | null>(null);

  const nome = recebedorNome ?? info?.recebedor_nome ?? nf?.recebedor_nome ?? "";
  const cpf = recebedorCpf ?? info?.recebedor_cpf ?? nf?.recebedor_cpf ?? "";
  const kmValor = km ?? info?.km_entrega ?? "";

  const pendentes = itens.filter((i) => !i.conferido && !(i.divergencia ?? "").trim());
  const divergentes = itens.filter((i) => (i.divergencia ?? "").trim());

  const bloqueios: string[] = [];
  if (pendentes.length) bloqueios.push(`${pendentes.length} item(ns) do checklist sem conferência`);
  if (!String(nome).trim() || !String(cpf).trim()) bloqueios.push("nome e CPF de quem recebeu");
  if (!aceite) bloqueios.push("aceite do comprador");
  const podeConcluir = bloqueios.length === 0;

  const refresh = () =>
    Promise.all([qc.invalidateQueries({ queryKey: ["chamado", chamadoId] }), invalidarProcesso(qc)]);

  async function patchInfo(values: Record<string, unknown>) {
    const { error } = await supabase
      .from("chamado_entrega_info" as never)
      .update(values as never)
      .eq("chamado_id", chamadoId);
    if (error) return toast.error(error.message);
    refresh();
  }

  async function patchItem(id: string, values: Record<string, unknown>) {
    const { error } = await supabase
      .from("entrega_checklist_itens" as never)
      .update(values as never)
      .eq("id", id);
    if (error) return toast.error(error.message);
    qc.invalidateQueries({ queryKey: ["chamado", chamadoId, "entrega-checklist"] });
  }

  async function enviarFotoItem(item: ChecklistItem, bruto: File) {
    if (!profile) return;
    setBusy(true);
    try {
      const file = await comprimirImagem(bruto);
      const path = await uploadComprovante(file, profile.id, chamadoId, "ENTREGA_CHECKLIST");
      await patchItem(item.id, { foto_url: path });
      toast.success("Foto anexada ao item.");
    } catch (e: any) {
      toast.error(e.message ?? "Falha no upload.");
    } finally {
      setBusy(false);
    }
  }

  async function enviarTermo(bruto: File) {
    if (!profile) return;
    setBusy(true);
    try {
      const file = await comprimirImagem(bruto);
      const path = await uploadComprovante(file, profile.id, chamadoId, "TERMO_ENTREGA");
      await patchInfo({ termo_entrega_url: path });
      toast.success("Termo de entrega anexado.");
    } catch (e: any) {
      toast.error(e.message ?? "Falha no upload.");
    } finally {
      setBusy(false);
    }
  }

  async function regerarChecklist() {
    setBusy(true);
    const { error } = await supabase.rpc("gerar_checklist_entrega" as never, { p_chamado: chamadoId } as never);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Checklist regerado.");
    checklist.refetch();
  }

  async function registrar() {
    setBusy(true);
    const { error } = await supabase.rpc("registrar_entrega" as never, {
      p_chamado: chamadoId,
      p_recebedor_nome: String(nome),
      p_recebedor_cpf: String(cpf),
      p_km: String(kmValor) || null,
      p_aceite: true,
    } as never);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Entrega registrada. Transferência de propriedade aberta.");
    invalidarProcesso(qc);
  }

  if (!info) {
    return (
      <Card className="p-4">
        <p className="text-sm text-muted-foreground">Dados da entrega não encontrados para este chamado.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <h3 className="text-base font-bold">Entrega do veículo</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Leitura label="Veículo" valor={veiculo?.prefixo_frota || veiculo?.prefixo || "—"} />
          <Leitura label="Placa" valor={veiculo?.placa || "—"} />
          <Leitura label="Nota fiscal" valor={nf?.numero_nf ? `nº ${nf.numero_nf}` : "—"} />
          <Leitura
            label="Agendada para"
            valor={nf?.data_entrega_agendada ? formatDate(nf.data_entrega_agendada) : "—"}
          />
        </div>
      </Card>

      <Card className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold">Checklist de entrega</h3>
          {editavel && (
            <Button variant="outline" className="h-11" disabled={busy} onClick={regerarChecklist}>
              Regerar checklist
            </Button>
          )}
        </div>
        {divergentes.length > 0 && (
          <div className="flex items-start gap-2 rounded-lg border border-status-aguardando bg-status-aguardando/15 p-3">
            <AlertCircle className="mt-0.5 h-4 w-4 text-status-aguardando" aria-hidden />
            <p className="text-sm">
              {divergentes.length} divergência(s) registrada(s). Comercial e Manutenção serão avisados na conclusão.
            </p>
          </div>
        )}
        <ul className="space-y-2">
          {itens.map((i) => (
            <li key={i.id} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-4">
              <div className="sm:col-span-2">
                <div className="text-xs uppercase text-muted-foreground">{ORIGEM_LABEL[i.origem] ?? i.origem}</div>
                <div className="text-sm font-bold">{i.descricao}</div>
                {i.foto_url && (
                  <div className="mt-2">
                    <AnexoVisualizador caminho={i.foto_url} />
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id={`ck-${i.id}`}
                  checked={i.conferido}
                  disabled={!editavel}
                  onCheckedChange={(v) => patchItem(i.id, { conferido: v === true })}
                />
                <Label htmlFor={`ck-${i.id}`} className="text-sm">
                  Conferido
                </Label>
              </div>
              <div className="flex items-end">
                <EntradaArquivo
                  accept="image/*"
                  size="sm"
                  desabilitado={!editavel || busy}
                  rotuloArquivo={i.foto_url ? "Substituir foto" : "Anexar foto"}
                  rotuloCamera="Tirar foto"
                  onArquivos={(f) => {
                    const a = Array.from(f)[0];
                    if (a) enviarFotoItem(i, a);
                  }}
                />
              </div>
              <div className="sm:col-span-4">
                <Label htmlFor={`${uid}-div-${i.id}`} className="text-xs">Divergência (se houver)</Label>
                <Input
                  id={`${uid}-div-${i.id}`}
                  className="h-11"
                  defaultValue={i.divergencia ?? ""}
                  disabled={!editavel}
                  onBlur={(e) =>
                    e.target.value !== (i.divergencia ?? "") && patchItem(i.id, { divergencia: e.target.value || null })
                  }
                />
              </div>
            </li>
          ))}
          {itens.length === 0 && (
            <li className="text-sm text-muted-foreground">Nenhum item no checklist. Use "Regerar checklist".</li>
          )}
        </ul>
      </Card>

      <Card className="space-y-3 p-4">
        <h3 className="text-base font-bold">Aceite do comprador</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <Label htmlFor={`${uid}-data-entrega`} className="text-xs">Data da entrega</Label>
            <Input
              id={`${uid}-data-entrega`}
              className="h-11"
              type="date"
              defaultValue={info.data_entrega ?? ""}
              disabled={!editavel}
              onBlur={(e) => e.target.value !== (info.data_entrega ?? "") && patchInfo({ data_entrega: e.target.value || null })}
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-hora-entrega`} className="text-xs">Hora</Label>
            <Input
              id={`${uid}-hora-entrega`}
              className="h-11"
              type="time"
              defaultValue={info.hora_entrega?.slice(0, 5) ?? ""}
              disabled={!editavel}
              onBlur={(e) =>
                e.target.value !== (info.hora_entrega?.slice(0, 5) ?? "") && patchInfo({ hora_entrega: e.target.value || null })
              }
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-km-entrega`} className="text-xs">KM na entrega</Label>
            <Input
              id={`${uid}-km-entrega`}
              className="h-11 tabular-nums"
              inputMode="numeric"
              value={String(kmValor)}
              disabled={!editavel}
              onChange={(e) => setKm(e.target.value)}
              onBlur={(e) => e.target.value !== (info.km_entrega ?? "") && patchInfo({ km_entrega: e.target.value || null })}
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-recebedor-nome`} className="text-xs">Recebedor — nome</Label>
            <Input
              id={`${uid}-recebedor-nome`}
              className="h-11"
              value={String(nome)}
              disabled={!editavel}
              onChange={(e) => setRecebedorNome(e.target.value)}
              onBlur={(e) => e.target.value !== (info.recebedor_nome ?? "") && patchInfo({ recebedor_nome: e.target.value || null })}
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
              value={String(cpf)}
              disabled={!editavel}
              onChange={(e) => setRecebedorCpf(e.target.value)}
              onBlur={(e) => e.target.value !== (info.recebedor_cpf ?? "") && patchInfo({ recebedor_cpf: e.target.value || null })}
            />
          </div>
          <div className="sm:col-span-3">
            <Label htmlFor={`${uid}-obs-entrega`} className="text-xs">Observações</Label>
            <Input
              id={`${uid}-obs-entrega`}
              className="h-11"
              defaultValue={info.observacoes ?? ""}
              disabled={!editavel}
              onBlur={(e) => e.target.value !== (info.observacoes ?? "") && patchInfo({ observacoes: e.target.value || null })}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <EntradaArquivo
            accept="application/pdf,image/*"
            desabilitado={!editavel || busy}
            rotuloArquivo={info.termo_entrega_url ? "Substituir termo de entrega" : "Anexar termo de entrega assinado"}
            rotuloCamera="Fotografar termo"
            onArquivos={(f) => {
              const a = Array.from(f)[0];
              if (a) enviarTermo(a);
            }}
          />
          {info.termo_entrega_url ? (
            <AnexoVisualizador caminho={info.termo_entrega_url} legenda="Termo de entrega" />
          ) : (
            <span className="text-xs text-muted-foreground">Termo ainda não anexado.</span>
          )}
        </div>

        {editavel && (
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex items-start gap-2">
              <Checkbox id="aceite" checked={aceite} onCheckedChange={(v) => setAceite(v === true)} />
              <Label htmlFor="aceite" className="text-sm">
                O comprador conferiu o veículo e aceitou a entrega nas condições acima.
              </Label>
            </div>
            <Textarea rows={2} placeholder="Notas internas (opcional)" disabled className="hidden" />
            <span
              className="inline-flex w-full sm:w-auto"
              title={podeConcluir ? undefined : `Pendências: ${bloqueios.join(", ")}.`}
            >
              <Button className="h-12 w-full sm:w-auto" disabled={!podeConcluir || busy} onClick={registrar}>
                {busy ? "Registrando…" : "Registrar entrega"}
              </Button>
            </span>
            {!podeConcluir && <p className="text-xs text-muted-foreground">Falta: {bloqueios.join(", ")}.</p>}
          </div>
        )}
        {concluido && (
          <p className="text-sm text-muted-foreground">
            Entrega registrada
            {info.aceite_em ? ` em ${formatDate(info.aceite_em)}` : ""}. Prazo de transferência de propriedade em curso.
          </p>
        )}
      </Card>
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
