import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { useProfile } from "@/hooks/use-profile";

export const Route = createFileRoute("/_authenticated/veiculos/novo")({
  head: () => ({
    meta: [
      { title: "Novo veículo — Workflow de Vendas" },
      { name: "description", content: "Cadastro de novo veículo desativado para venda." },
      { property: "og:title", content: "Novo veículo" },
      { property: "og:description", content: "Registro inicial do veículo no processo de venda." },
    ],
  }),
  component: NovoVeiculoPage,
});

type FormState = {
  prefixo_frota: string;
  placa: string;
  observ_veiculo: string;
  renavam: string;
  ano_fabricacao: string;
  ano_modelo: string;
  marca: string;
  modelo_chassi: string;
  quilometragem: string;
  config_eixos: string;
  marca_carroceria: string;
  modelo_carroceria: string;
  acessorios: string;
  capacidade: string;
  operacao: string;
  tipo: string;
  empresa: string;
  ata_validacao: string;
  sugerido_para_venda: string;
  preco_ata: string;
  deposito_em_conta: string;
  valor_a_receber: string;
  valor_de_venda: string;
  desconto_pct: string;
  pagamento_via: string;
  observacao_geral: string;
};

const empty: FormState = {
  prefixo_frota: "", placa: "", observ_veiculo: "", renavam: "",
  ano_fabricacao: "", ano_modelo: "", marca: "", modelo_chassi: "",
  quilometragem: "", config_eixos: "", marca_carroceria: "", modelo_carroceria: "",
  acessorios: "", capacidade: "", operacao: "", tipo: "", empresa: "",
  ata_validacao: "", sugerido_para_venda: "", preco_ata: "", deposito_em_conta: "",
  valor_a_receber: "", valor_de_venda: "", desconto_pct: "", pagamento_via: "",
  observacao_geral: "",
};

function num(v: string): number | null {
  if (!v.trim()) return null;
  const s = v.trim().replace(/[R$\s%]/g, "");
  const norm = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}
function int(v: string): number | null {
  const n = num(v);
  return n == null ? null : Math.trunc(n);
}

function NovoVeiculoPage() {
  const navigate = useNavigate();
  const { data: profile } = useProfile();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>(empty);

  function upd<K extends keyof FormState>(k: K, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    const prefixo = form.prefixo_frota.trim();
    const placa = form.placa.trim().toUpperCase();
    if (!prefixo) return toast.error("Prefixo/Frota é obrigatório.");
    if (!placa) return toast.error("Placa é obrigatória.");

    setSaving(true);
    // Checa duplicidade de placa
    const { data: dup } = await supabase.from("veiculos").select("id").eq("placa", placa).maybeSingle();
    if (dup) {
      setSaving(false);
      return toast.error("Já existe veículo com esta placa.");
    }

    const payload: any = {
      prefixo,
      prefixo_frota: prefixo,
      placa,
      observ_veiculo: form.observ_veiculo.trim() || null,
      renavam: form.renavam.trim() || null,
      ano_fabricacao: int(form.ano_fabricacao),
      ano_modelo: int(form.ano_modelo),
      marca: form.marca.trim() || null,
      modelo: form.modelo_chassi.trim() || null,
      modelo_chassi: form.modelo_chassi.trim() || null,
      quilometragem: num(form.quilometragem),
      config_eixos: form.config_eixos.trim() || null,
      marca_carroceria: form.marca_carroceria.trim() || null,
      modelo_carroceria: form.modelo_carroceria.trim() || null,
      acessorios: form.acessorios.trim() || null,
      capacidade: int(form.capacidade),
      operacao: form.operacao.trim() || null,
      tipo: form.tipo.trim() || null,
      empresa: form.empresa.trim() || null,
      ata_validacao: int(form.ata_validacao),
      sugerido_para_venda: num(form.sugerido_para_venda),
      preco_ata: num(form.preco_ata),
      deposito_em_conta: num(form.deposito_em_conta),
      valor_a_receber: num(form.valor_a_receber),
      valor_de_venda: num(form.valor_de_venda),
      desconto_pct: num(form.desconto_pct),
      pagamento_via: form.pagamento_via.trim() || null,
      filial: form.empresa.trim() || null,
      unidade: form.empresa.trim() || null,
      observacao_geral: form.observacao_geral.trim() || null,
      status_veiculo: "DISPONIVEL",
      status: "CADASTRADO",
      criado_por: profile.id,
      solicitante_id: profile.id,
    };

    const { data, error } = await supabase.from("veiculos").insert(payload).select("id").single();
    if (error) {
      setSaving(false);
      return toast.error(error.message);
    }
    await supabase.rpc("auditar", {
      _ent_tipo: "veiculo",
      _ent_id: data!.id,
      _acao: "CADASTRO_MANUAL",
      _campo: "placa",
      _antes: null,
      _depois: placa,
    } as never);
    toast.success("Veículo cadastrado.");
    navigate({ to: "/veiculos/$id" as never, params: { id: data!.id } as never });
  }


  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHeader title="Novo veículo" subtitle="Cadastro manual — preencha ao menos Prefixo, Placa e Chassi" back fallbackTo="/veiculos" />

      <div className="flex justify-end">
        <Button asChild variant="outline">
          <Link to="/admin/importar-veiculos">Importar planilha</Link>
        </Button>
      </div>

      <Card className="p-6">
        <form onSubmit={submit} className="space-y-6">
          <Section title="Identificação">
            <Field id="prefixo_frota" label="Prefixo/Frota *" value={form.prefixo_frota} onChange={(v) => upd("prefixo_frota", v)} />
            <Field id="placa" label="Placa *" value={form.placa} onChange={(v) => upd("placa", v.toUpperCase())} />
            <Field id="renavam" label="Renavam" value={form.renavam} onChange={(v) => upd("renavam", v)} />
            <div className="sm:col-span-2 lg:col-span-3">
              <Label htmlFor="observ_veiculo">Observ. veículo</Label>
              <Input id="observ_veiculo" value={form.observ_veiculo} onChange={(e) => upd("observ_veiculo", e.target.value)} />
            </div>
          </Section>

          <Section title="Chassi / Motorização">
            <Field id="ano_fabricacao" label="Fab. (ano)" value={form.ano_fabricacao} onChange={(v) => upd("ano_fabricacao", v)} inputMode="numeric" />
            <Field id="ano_modelo" label="Ano modelo" value={form.ano_modelo} onChange={(v) => upd("ano_modelo", v)} inputMode="numeric" />
            <Field id="marca" label="Marca chassi" value={form.marca} onChange={(v) => upd("marca", v)} />
            <Field id="modelo_chassi" label="Modelo chassi" value={form.modelo_chassi} onChange={(v) => upd("modelo_chassi", v)} />
            <Field id="quilometragem" label="KM" value={form.quilometragem} onChange={(v) => upd("quilometragem", v)} inputMode="decimal" />
            <Field id="config_eixos" label="Config. eixos" value={form.config_eixos} onChange={(v) => upd("config_eixos", v)} />
          </Section>

          <Section title="Carroceria e operação">
            <Field id="marca_carroceria" label="Marca carroceria" value={form.marca_carroceria} onChange={(v) => upd("marca_carroceria", v)} />
            <Field id="modelo_carroceria" label="Modelo carroceria" value={form.modelo_carroceria} onChange={(v) => upd("modelo_carroceria", v)} />
            <Field id="capacidade" label="Capacidade (lugares)" value={form.capacidade} onChange={(v) => upd("capacidade", v)} inputMode="numeric" />
            <Field id="operacao" label="Operação" value={form.operacao} onChange={(v) => upd("operacao", v)} />
            <Field id="tipo" label="Tipo" value={form.tipo} onChange={(v) => upd("tipo", v)} />
            <Field id="empresa" label="Empresa" value={form.empresa} onChange={(v) => upd("empresa", v)} />
            <div className="sm:col-span-2 lg:col-span-3">
              <Label htmlFor="acessorios">Acessórios</Label>
              <Textarea id="acessorios" rows={2} value={form.acessorios} onChange={(e) => upd("acessorios", e.target.value)} />
            </div>
          </Section>

          <Section title="Comercial / Financeiro">
            <Field id="ata_validacao" label="Ata de validação (ano)" value={form.ata_validacao} onChange={(v) => upd("ata_validacao", v)} inputMode="numeric" />
            <Field id="sugerido_para_venda" label="Sugerido p/ venda (R$)" value={form.sugerido_para_venda} onChange={(v) => upd("sugerido_para_venda", v)} inputMode="decimal" />
            <Field id="preco_ata" label="Valor na ata (R$)" value={form.preco_ata} onChange={(v) => upd("preco_ata", v)} inputMode="decimal" />
            <Field id="valor_de_venda" label="Valor de venda (R$)" value={form.valor_de_venda} onChange={(v) => upd("valor_de_venda", v)} inputMode="decimal" />
            <Field id="deposito_em_conta" label="Depósito em conta (R$)" value={form.deposito_em_conta} onChange={(v) => upd("deposito_em_conta", v)} inputMode="decimal" />
            <Field id="valor_a_receber" label="Valor a receber (R$)" value={form.valor_a_receber} onChange={(v) => upd("valor_a_receber", v)} inputMode="decimal" />
            <Field id="desconto_pct" label="Desconto (%)" value={form.desconto_pct} onChange={(v) => upd("desconto_pct", v)} inputMode="decimal" />
            <Field id="pagamento_via" label="Pagamento via" value={form.pagamento_via} onChange={(v) => upd("pagamento_via", v)} />
          </Section>

          <div>
            <Label htmlFor="observacao_geral">Observação geral</Label>
            <Textarea id="observacao_geral" rows={3} value={form.observacao_geral} onChange={(e) => upd("observacao_geral", e.target.value)} />
          </div>

          <div className="flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={() => navigate({ to: "/veiculos" as never })}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving} className="h-12">
              {saving ? "Salvando…" : "Cadastrar veículo"}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="space-y-3">
    <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h3>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
  </div>
);

const Field = ({
  id, label, value, onChange, type = "text", inputMode,
}: {
  id: keyof FormState; label: string; value: string;
  onChange: (v: string) => void; type?: string;
  inputMode?: "text" | "numeric" | "decimal";
}) => (
  <div>
    <Label htmlFor={id}>{label}</Label>
    <Input id={id} type={type} inputMode={inputMode} value={value} onChange={(e) => onChange(e.target.value)} />
  </div>
);

