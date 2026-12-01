import { useId, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { CheckCircle2, Circle, Paperclip } from "lucide-react";
import { EntradaArquivo } from "@/components/entrada-arquivo";
import { comprimirImagem } from "@/lib/comprimir-imagem";
import { useProfile } from "@/hooks/use-profile";
import { podeEditar } from "@/lib/perfis";
import { formatBRL, formatDate } from "@/lib/format";
import { uploadComprovante } from "@/lib/comprovantes";
import { AnexoVisualizador } from "@/components/anexo-visualizador";
import { invalidarProcesso } from "@/lib/invalidar";

interface Recebimento {
  id: string;
  tipo: "SINAL" | "QUITACAO";
  valor: number;
  data_recebimento: string;
  comprovante_url: string | null;
  forma_recebimento: string | null;
  observacao: string | null;
  created_at: string;
}

interface VeiculoLote {
  veiculo_id: string;
  rotulo: string;
  valor_individual: number;
}

const MARCOS = [
  {
    tipo: "SINAL" as const,
    label: "Sinal",
    efeito: "Confirma o início do pagamento. Não libera a Preparação.",
  },
  {
    tipo: "QUITACAO" as const,
    label: "Quitação",
    efeito: "Libera o acionamento da Preparação de todos os veículos da oportunidade.",
  },
];

export function ChamadoFinanceiroForm({ chamadoId, concluido }: { chamadoId: string; concluido: boolean }) {
  const uid = useId();
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const editavel = podeEditar(profile?.perfil, "financeiro") && !concluido;
  const [tipo, setTipo] = useState<"SINAL" | "QUITACAO">("SINAL");
  const [valor, setValor] = useState("");
  const [forma, setForma] = useState("");
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [concluindo, setConcluindo] = useState(false);

  const ctx = useQuery({
    queryKey: ["chamado", chamadoId, "financeiro-ctx"],
    queryFn: async () => {
      const { data: ch } = await supabase
        .from("chamados")
        .select("veiculo_id,oportunidade_id")
        .eq("id", chamadoId)
        .maybeSingle();
      const veiculoId = ch?.veiculo_id ?? null;
      let oportunidadeId = (ch as any)?.oportunidade_id ?? null;

      if (!oportunidadeId && veiculoId) {
        const { data: ov } = await supabase
          .from("oportunidade_veiculos")
          .select("oportunidade_id")
          .eq("veiculo_id", veiculoId)
          .limit(1)
          .maybeSingle();
        oportunidadeId = ov?.oportunidade_id ?? null;
      }

      let veiculos: VeiculoLote[] = [];
      let total = 0;
      let codigoOportunidade: string | null = null;

      if (oportunidadeId) {
        const { data: op } = await supabase
          .from("oportunidades")
          .select("codigo,valor_proposto,valor_total_proposto")
          .eq("id", oportunidadeId)
          .maybeSingle();
        codigoOportunidade = op?.codigo ?? null;

        const { data: itens } = await supabase
          .from("oportunidade_veiculos")
          .select("veiculo_id,valor_individual,veiculos(prefixo_frota,prefixo,placa)")
          .eq("oportunidade_id", oportunidadeId);

        veiculos = (itens ?? []).map((i: any) => ({
          veiculo_id: i.veiculo_id,
          rotulo: i.veiculos?.prefixo_frota || i.veiculos?.prefixo || i.veiculos?.placa || "Veículo",
          valor_individual: Number(i.valor_individual ?? 0),
        }));
        const soma = veiculos.reduce((s, v) => s + v.valor_individual, 0);
        total = Number((op as any)?.valor_total_proposto ?? op?.valor_proposto ?? soma ?? 0);
      } else if (veiculoId) {
        const { data: v } = await supabase
          .from("veiculos_seg")
          .select("id,prefixo_frota,prefixo,placa,valor_de_venda")
          .eq("id", veiculoId)
          .maybeSingle();
        total = Number(v?.valor_de_venda ?? 0);
        if (v) {
          veiculos = [
            {
              veiculo_id: v.id as string,
              rotulo: v.prefixo_frota || v.prefixo || v.placa || "Veículo",
              valor_individual: total,
            },
          ];
        }
      }

      const idsVeiculos = veiculos.map((v) => v.veiculo_id);
      let rows: Recebimento[] = [];
      if (oportunidadeId || idsVeiculos.length) {
        const filtro = oportunidadeId
          ? `oportunidade_id.eq.${oportunidadeId}${idsVeiculos.length ? `,veiculo_id.in.(${idsVeiculos.join(",")})` : ""}`
          : `veiculo_id.in.(${idsVeiculos.join(",")})`;
        const { data: recs } = await supabase
          .from("recebimentos")
          .select("id,tipo,valor,data_recebimento,comprovante_url,forma_recebimento,observacao,created_at")
          .or(filtro)
          .order("created_at", { ascending: false });
        rows = (recs ?? []) as unknown as Recebimento[];
      }

      return { oportunidadeId, codigoOportunidade, veiculos, total, rows };
    },
  });

  const rows = ctx.data?.rows ?? [];
  const veiculos = ctx.data?.veiculos ?? [];
  const porTipo = (t: "SINAL" | "QUITACAO") => rows.find((r) => r.tipo === t);
  const temQuitacao = !!porTipo("QUITACAO");
  const valorTotal = ctx.data?.total ?? 0;
  const totalRecebido = rows.reduce((s, r) => s + Number(r.valor ?? 0), 0);
  const saldo = Math.max(valorTotal - totalRecebido, 0);
  const pctQuitado = valorTotal > 0 ? Math.min(Math.round((totalRecebido / valorTotal) * 100), 100) : 0;
  const quitacaoIntegral = temQuitacao && (valorTotal <= 0 || totalRecebido >= valorTotal);
  const motivoBloqueio = !temQuitacao
    ? "Registre a quitação antes de concluir o chamado financeiro."
    : !quitacaoIntegral
      ? "O total recebido ainda é menor que o valor total da oportunidade."
      : undefined;

  async function confirmar() {
    if (!profile) return;
    const v = Number(valor.replace(",", "."));
    if (!Number.isFinite(v) || v <= 0) return toast.error("Informe um valor válido.");
    if (tipo === "QUITACAO" && !file) {
      return toast.error("O comprovante é obrigatório para registrar a quitação.");
    }
    setBusy(true);
    try {
      let comprovante: string | null = null;
      if (file) comprovante = await uploadComprovante(file, profile.id, chamadoId, "COMPROVANTE_RECEBIMENTO");
      const { error } = await supabase.rpc("confirmar_recebimento" as any, {
        p_chamado: chamadoId,
        p_tipo: tipo,
        p_valor: v,
        p_data: data,
        p_comprovante: comprovante,
        p_forma: forma.trim() || null,
      });
      if (error) throw error;
      toast.success(tipo === "SINAL" ? "Sinal confirmado." : "Quitação confirmada.");
      setValor("");
      setForma("");
      setFile(null);
      invalidarProcesso(qc);
    } catch (e: any) {
      toast.error(e.message ?? "Falha ao confirmar recebimento.");
    } finally {
      setBusy(false);
    }
  }

  async function concluir() {
    setConcluindo(true);
    const { error } = await supabase.rpc("concluir_chamado_area" as any, {
      p_chamado: chamadoId,
      p_comentario: null,
    });
    setConcluindo(false);
    if (error) return toast.error(error.message);
    toast.success("Chamado financeiro concluído.");
    invalidarProcesso(qc);
  }

  return (
    <Card className="p-4 space-y-5">
      <div>
        <h3 className="text-base font-bold">
          Marcos financeiros
          {ctx.data?.codigoOportunidade ? (
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              Oportunidade {ctx.data.codigoOportunidade} · {veiculos.length} veículo(s)
            </span>
          ) : null}
        </h3>
        <ul className="mt-3 space-y-2">
          {MARCOS.map((m) => {
            const r = porTipo(m.tipo);
            const ok = !!r;
            return (
              <li key={m.tipo} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {ok ? (
                      <CheckCircle2 className="h-5 w-5 text-status-aprovado" aria-hidden />
                    ) : (
                      <Circle className="h-5 w-5 text-muted-foreground" aria-hidden />
                    )}
                    <span className="text-sm font-bold uppercase tracking-wide">{m.label}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        ok
                          ? "bg-status-aprovado text-status-aprovado-foreground"
                          : "bg-status-aguardando text-status-aguardando-foreground"
                      }`}
                    >
                      {ok ? "Confirmado" : "Aguardando"}
                    </span>
                  </div>
                  {r && (
                    <div className="flex items-center gap-3 text-sm">
                      <strong className="tabular-nums">{formatBRL(r.valor)}</strong>
                      <span className="text-muted-foreground">{formatDate(r.data_recebimento)}</span>
                      {r.comprovante_url ? (
                        <AnexoVisualizador caminho={r.comprovante_url} legenda="Comprovante" />
                      ) : (
                        <span className="text-xs text-muted-foreground">Sem comprovante</span>
                      )}
                    </div>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {m.efeito}
                  {r?.forma_recebimento || r?.observacao ? ` · Forma: ${r.forma_recebimento ?? r.observacao}` : ""}
                </p>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-border p-3">
          <div className="text-xs uppercase text-muted-foreground">Valor total da oportunidade</div>
          <div className="text-lg font-bold tabular-nums">{formatBRL(valorTotal)}</div>
        </div>
        <div className="rounded-lg border border-border p-3">
          <div className="text-xs uppercase text-muted-foreground">Total recebido</div>
          <div className="text-lg font-bold tabular-nums">{formatBRL(totalRecebido)}</div>
        </div>
        <div className="rounded-lg border border-border p-3">
          <div className="text-xs uppercase text-muted-foreground">Saldo a receber</div>
          <div className="text-lg font-bold tabular-nums">{formatBRL(saldo)}</div>
        </div>
        <div className="rounded-lg border border-border p-3">
          <div className="text-xs uppercase text-muted-foreground">% quitado</div>
          <div className="text-lg font-bold tabular-nums">{pctQuitado}%</div>
          <Progress value={pctQuitado} className="mt-2 h-2" />
        </div>
      </div>

      {veiculos.length > 0 && (
        <div>
          <h4 className="text-sm font-bold uppercase text-muted-foreground">
            Rateio informativo por veículo
          </h4>
          <ul className="mt-2 divide-y divide-border">
            {veiculos.map((v) => {
              const proporcao = valorTotal > 0 ? v.valor_individual / valorTotal : 0;
              return (
                <li key={v.veiculo_id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                  <span className="font-semibold">{v.rotulo}</span>
                  <span className="text-muted-foreground tabular-nums">
                    Valor {formatBRL(v.valor_individual)} · Rateio do recebido{" "}
                    <strong className="text-foreground">{formatBRL(totalRecebido * proporcao)}</strong>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">
            Rateio apenas informativo — sinal e quitação são registrados uma vez para toda a oportunidade.
          </p>
        </div>
      )}

      {editavel ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <Label htmlFor={`${uid}-tipo`} className="text-xs">Tipo</Label>
            <select
              id={`${uid}-tipo`}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-base"
              value={tipo}
              onChange={(e) => setTipo(e.target.value as "SINAL" | "QUITACAO")}
            >
              <option value="SINAL">Sinal</option>
              <option value="QUITACAO">Quitação</option>
            </select>
          </div>
          <div>
            <Label htmlFor={`${uid}-valor`} className="text-xs">Valor recebido (R$)</Label>
            <Input id={`${uid}-valor`} className="h-11" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} />
          </div>
          <div>
            <Label htmlFor={`${uid}-forma`} className="text-xs">Forma de recebimento</Label>
            <Input
              id={`${uid}-forma`}
              className="h-11"
              placeholder="PIX, TED, boleto…"
              value={forma}
              onChange={(e) => setForma(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor={`${uid}-data`} className="text-xs">Data do recebimento</Label>
            <Input id={`${uid}-data`} className="h-11" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>
          <div className="flex items-end">
            <EntradaArquivo
              accept="image/*,application/pdf"
              size="sm"
              desabilitado={busy}
              rotuloArquivo={file ? file.name : tipo === "QUITACAO" ? "Comprovante (obrigatório)" : "Comprovante"}
              rotuloCamera="Fotografar comprovante"
              onArquivos={(f) => {
                const a = Array.from(f)[0];
                if (a) void comprimirImagem(a).then(setFile);
              }}
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-5 flex flex-wrap gap-2">
            <Button className="h-12 w-full sm:w-auto" disabled={busy} onClick={confirmar}>
              {busy ? "Confirmando…" : "Confirmar recebimento"}
            </Button>
            <span className="inline-flex w-full sm:w-auto" title={motivoBloqueio}>
              <Button
                variant="outline"
                className="h-12 w-full sm:w-auto"
                disabled={!quitacaoIntegral || concluindo}
                onClick={concluir}
              >
                {concluindo ? "Concluindo…" : "Concluir chamado"}
              </Button>
            </span>
          </div>
          {motivoBloqueio && (
            <p className="sm:col-span-2 lg:col-span-5 text-xs font-medium text-status-aguardando">
              {motivoBloqueio}
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          {concluido ? "Chamado financeiro concluído." : "Somente o Financeiro pode registrar o recebimento."}
        </p>
      )}

      <div>
        <h4 className="text-sm font-bold uppercase text-muted-foreground">Recebimentos registrados</h4>
        <ul className="mt-2 divide-y divide-border">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between py-2 text-sm">
              <span>
                {r.tipo === "SINAL" ? "Sinal" : "Quitação"} · {formatDate(r.data_recebimento)}
                {r.forma_recebimento || r.observacao ? ` · ${r.forma_recebimento ?? r.observacao}` : ""}
              </span>
              <strong className="tabular-nums">{formatBRL(r.valor)}</strong>
            </li>
          ))}
          {rows.length === 0 && (
            <li className="py-2 text-sm text-muted-foreground">Nenhum recebimento registrado.</li>
          )}
        </ul>
      </div>
    </Card>
  );
}
