import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useProfile } from "@/hooks/use-profile";
import { useNomeVendedorLogado } from "@/hooks/use-vendedor-nome";
import { toast } from "sonner";
import {
  ETAPAS,
  ETAPA_LABEL,
  SITUACAO_LABEL,
  UFS,
  apenasDigitos,
  documentoValidoPorTipo,
  ERRO_DOCUMENTO_DUPLICADO,
  erroDocumento,
  ehGestao,
  emailValido,
  etapaClasse,
  mascaraDocumento,
  mascaraTelefone,
  podeUsarClientes,
  veiculoRotulo,
  type ClienteEtapa,
  type InteresseSituacao,
} from "@/lib/clientes";
import { formatBRL, formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Plus, Trash2 } from "lucide-react";
import { invalidarCliente } from "@/lib/invalidar";
import { statusVeiculoLabel } from "@/lib/veiculo-status";
import { SolicitarOrcamentoModal } from "@/components/solicitar-orcamento-modal";

export const Route = createFileRoute("/_authenticated/clientes/$id")({
  head: () => ({
    meta: [
      { title: "Ficha do cliente — Workflow de Vendas" },
      { name: "description", content: "Dados do cliente, veículos de interesse e histórico da negociação." },
      { property: "og:title", content: "Ficha do cliente" },
      { property: "og:description", content: "Acompanhe a prospecção do cliente até o fechamento." },
    ],
  }),
  component: FichaCliente,
  errorComponent: ({ error }) => (
    <div role="alert" className="p-6 text-sm text-destructive">{error.message}</div>
  ),
  notFoundComponent: () => <div className="p-6 text-sm text-muted-foreground">Cliente não encontrado.</div>,
});

function FichaCliente() {
  const { id } = Route.useParams();
  const { data: profile } = useProfile();
  const qc = useQueryClient();
  const gestao = ehGestao(profile?.perfil);
  const autorizado = podeUsarClientes(profile?.perfil);

  const cliente = useQuery({
    queryKey: ["clientes", id],
    enabled: autorizado,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clientes")
        .select("*, vendedor:profiles!clientes_vendedor_id_fkey(nome, nome_completo)")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const interesses = useQuery({
    queryKey: ["clientes", id, "interesses"],
    enabled: autorizado,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cliente_interesses")
        .select("*, veiculo:veiculos(id, prefixo, prefixo_frota, placa, modelo, status_veiculo)")
        .eq("cliente_id", id)
        .order("created_at");
      if (error) throw error;
      const linhas = data ?? [];
      // Valores financeiros vêm da visão segura: para perfis sem permissão
      // comercial eles chegam nulos, sem quebrar a listagem.
      const ids = Array.from(new Set(linhas.map((r: any) => r.veiculo?.id).filter(Boolean)));
      let precos = new Map<string, { preco_sugerido_venda: number | null; preco_ata: number | null }>();
      if (ids.length) {
        const { data: fin } = await supabase
          .from("veiculos_seg")
          .select("id, preco_sugerido_venda, preco_ata")
          .in("id", ids as string[]);
        precos = new Map((fin ?? []).map((f: any) => [f.id, f]));
      }
      return linhas.map((r: any) =>
        r.veiculo ? { ...r, veiculo: { ...r.veiculo, ...(precos.get(r.veiculo.id) ?? { preco_sugerido_venda: null, preco_ata: null }) } } : r,
      );
    },
  });

  const interacoes = useQuery({
    queryKey: ["clientes", id, "interacoes"],
    enabled: autorizado,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cliente_interacoes")
        .select("*")
        .eq("cliente_id", id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const vendedores = useQuery({
    queryKey: ["clientes", "vendedores"],
    enabled: autorizado && gestao,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("id, nome, nome_completo")
        .in("perfil", ["comercial", "gerente_comercial"])
        .eq("ativo", true)
        .order("nome");
      return data ?? [];
    },
  });

  function invalidar() {
    invalidarCliente(qc);
    qc.invalidateQueries({ queryKey: ["cliente", id] });
  }

  if (!autorizado) {
    return (
      <div>
        <PageHeader title="Cliente" back fallbackTo="/clientes" />
        <Card className="p-6 text-sm text-muted-foreground">Você não tem acesso a esta área.</Card>
      </div>
    );
  }

  if (cliente.isLoading) {
    return (
      <div>
        <PageHeader title="Cliente" back fallbackTo="/clientes" />
        <Card className="p-6 text-sm text-muted-foreground">Carregando…</Card>
      </div>
    );
  }

  const c = cliente.data as any;
  if (!c) {
    return (
      <div>
        <PageHeader title="Cliente" back fallbackTo="/clientes" />
        <Card className="p-6 text-sm text-muted-foreground">Cliente não encontrado.</Card>
      </div>
    );
  }

  const totalInteresse = (interesses.data ?? []).reduce(
    (s: number, i: any) => s + Number(i.custo ?? 0),
    0,
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title={c.nome}
        subtitle={`${c.documento ? mascaraDocumento(c.documento) : "Sem documento"} · ${c.uf || "UF —"}`}
        back
        fallbackTo="/clientes"
        actions={
          <div className="flex items-center gap-2">
            <span className={cn("rounded-md px-3 py-2 text-xs font-bold uppercase", etapaClasse(c.etapa))}>
              {ETAPA_LABEL[c.etapa as ClienteEtapa]}
            </span>
            {gestao && <ExcluirCliente cliente={c} />}
          </div>
        }
      />

      <DadosCliente cliente={c} gestao={gestao} vendedores={vendedores.data ?? []} onSaved={invalidar} />

      <Interesses
        clienteId={id}
        itens={interesses.data ?? []}
        total={totalInteresse}
        onChanged={invalidar}
      />

      <Acompanhamento
        cliente={c}
        interacoes={interacoes.data ?? []}
        autorId={profile?.id}
        onChanged={invalidar}
      />
    </div>
  );
}

function DadosCliente({
  cliente,
  gestao,
  vendedores,
  onSaved,
}: {
  cliente: any;
  gestao: boolean;
  vendedores: any[];
  onSaved: () => void;
}) {
  const uid = useId();
  const { data: profile } = useProfile();
  const nomeVendedorLogado = useNomeVendedorLogado();
  const [form, setForm] = useState({
    nome: cliente.nome ?? "",
    tipo_cliente: cliente.tipo_cliente ?? "PF",
    documento: cliente.documento ?? "",
    telefone: cliente.telefone ?? "",
    email: cliente.email ?? "",
    uf: cliente.uf ?? "",
    origem: cliente.origem ?? "",
    observacoes: cliente.observacoes ?? "",
    vendedor_id: cliente.vendedor_id ?? profile?.id ?? "",
  });

  const salvar = useMutation({
    mutationFn: async () => {
      if (!form.nome.trim()) throw new Error("Informe o nome do cliente.");
      if (!documentoValidoPorTipo(form.documento, form.tipo_cliente))
        throw new Error(erroDocumento(form.tipo_cliente));
      if (!emailValido(form.email)) throw new Error("E-mail inválido.");
      const { error } = await supabase
        .from("clientes")
        .update({
          nome: form.nome.trim(),
          tipo_cliente: form.tipo_cliente,
          documento: apenasDigitos(form.documento) || null,
          telefone: apenasDigitos(form.telefone) || null,
          email: form.email.trim() || null,
          uf: form.uf || null,
          origem: form.origem.trim() || null,
          observacoes: form.observacoes.trim() || null,
          vendedor_id: form.vendedor_id || null,
        })
        .eq("id", cliente.id);
      if (error) {
        if ((error as any).code === "23505") throw new Error(ERRO_DOCUMENTO_DUPLICADO);
        throw error;
      }
    },
    onSuccess: () => {
      toast.success("Dados atualizados.");
      onSaved();
    },
    onError: (e: any) => toast.error(e.message || "Não foi possível salvar."),
  });

  return (
    <Card className="grid gap-4 p-5 sm:grid-cols-2">
      <h2 className="sm:col-span-2 text-base font-bold text-foreground">Dados do cliente</h2>
      <div className="sm:col-span-2">
        <Label htmlFor="c-nome">Cliente</Label>
        <Input id="c-nome" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />
      </div>
      <div>
        <Label htmlFor={`${uid}-tipo`}>Tipo</Label>
        <Select value={form.tipo_cliente} onValueChange={(v) => setForm({ ...form, tipo_cliente: v })}>
          <SelectTrigger id={`${uid}-tipo`}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="PF">Pessoa física</SelectItem>
            <SelectItem value="PJ">Pessoa jurídica</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label htmlFor="c-doc">CPF / CNPJ</Label>
        <Input
          id="c-doc"
          inputMode="numeric"
          value={mascaraDocumento(form.documento)}
          onChange={(e) => setForm({ ...form, documento: apenasDigitos(e.target.value).slice(0, 14) })}
        />
      </div>
      <div>
        <Label htmlFor="c-tel">Telefone</Label>
        <Input
          id="c-tel"
          inputMode="tel"
          value={mascaraTelefone(form.telefone)}
          onChange={(e) => setForm({ ...form, telefone: apenasDigitos(e.target.value).slice(0, 11) })}
        />
      </div>
      <div>
        <Label htmlFor="c-mail">E-mail</Label>
        <Input id="c-mail" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
      </div>
      <div>
        <Label htmlFor={`${uid}-uf`}>UF de entrega</Label>
        <Select value={form.uf} onValueChange={(v) => setForm({ ...form, uf: v })}>
          <SelectTrigger id={`${uid}-uf`}><SelectValue placeholder="Selecione" /></SelectTrigger>
          <SelectContent>
            {UFS.map((u) => (
              <SelectItem key={u} value={u}>{u}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label htmlFor="c-origem">Origem do contato</Label>
        <Input id="c-origem" value={form.origem} onChange={(e) => setForm({ ...form, origem: e.target.value })} />
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor={`${uid}-vendedor`}>Vendedor responsável</Label>
        {gestao ? (
          <Select value={form.vendedor_id} onValueChange={(v) => setForm({ ...form, vendedor_id: v })}>
            <SelectTrigger id={`${uid}-vendedor`}><SelectValue placeholder="Selecione" /></SelectTrigger>
            <SelectContent>
              {vendedores.map((v) => (
                <SelectItem key={v.id} value={v.id}>{v.nome_completo || v.nome || "Sem nome"}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : (
          <div className="text-base font-medium text-foreground">
            {cliente.vendedor?.nome_completo || cliente.vendedor?.nome || nomeVendedorLogado}
          </div>
        )}
      </div>
      <div className="sm:col-span-2">
        <Label htmlFor="c-obs">Observações</Label>
        <Textarea id="c-obs" rows={3} value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} />
      </div>
      <div className="sm:col-span-2">
        <Button className="h-12" onClick={() => salvar.mutate()} disabled={salvar.isPending}>
          {salvar.isPending ? "Salvando…" : "Salvar dados"}
        </Button>
      </div>
    </Card>
  );
}

function parseValorBR(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function Interesses({
  clienteId,
  itens,
  total,
  onChanged,
}: {
  clienteId: string;
  itens: any[];
  total: number;
  onChanged: () => void;
}) {
  const uid = useId();
  const { data: profile } = useProfile();
  const podeAgir = ["comercial", "gerente_comercial", "administrador"].includes(profile?.perfil ?? "");
  const [busca, setBusca] = useState("");
  const [modalVeiculo, setModalVeiculo] = useState<any | null>(null);
  const [reservado, setReservado] = useState(false);

  const veiculosInteresse = itens.map((i: any) => i.veiculo?.id).filter(Boolean);

  const chamadosAbertos = useQuery({
    queryKey: ["clientes", clienteId, "interesses", "chamados-orcamento", veiculosInteresse],
    enabled: veiculosInteresse.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("chamados")
        .select("veiculo_id")
        .eq("tipo", "ORCAMENTO")
        .in("veiculo_id", veiculosInteresse)
        .in("status", ["ABERTO", "EM_ANDAMENTO", "PENDENTE_TERCEIRO"]);
      return (data ?? []).map((c: any) => c.veiculo_id as string);
    },
  });

  const veiculos = useQuery({
    queryKey: ["clientes", "veiculos-busca", busca],
    enabled: busca.trim().length >= 2,
    queryFn: async () => {
      const termo = busca.trim();
      const { data } = await supabase
        .from("veiculos_seg")
        .select("id, prefixo, prefixo_frota, placa, modelo, status_veiculo, preco_sugerido_venda, preco_ata")
        .or(`prefixo_frota.ilike.%${termo}%,prefixo.ilike.%${termo}%,placa.ilike.%${termo}%,modelo.ilike.%${termo}%`)
        .not("status_veiculo", "in", '("ENTREGUE","CANCELADO")')
        .limit(10);
      return data ?? [];
    },
  });

  const adicionar = useMutation({
    mutationFn: async (v: any) => {
      const { error } = await supabase.from("cliente_interesses").insert({
        cliente_id: clienteId,
        veiculo_id: v.id,
        custo: v.preco_sugerido_venda ?? v.preco_ata ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setBusca("");
      toast.success("Veículo adicionado.");
      onChanged();
    },
    onError: (e: any) => {
      if (e?.code === "23505" || String(e?.message ?? "").includes("duplicate key")) {
        toast.error("Este veículo já está nos interesses deste cliente.");
        return;
      }
      toast.error(e.message || "Não foi possível adicionar.");
    },
  });

  const iniciarNegociacao = useMutation({
    mutationFn: async (veiculoId: string) => {
      const { error } = await supabase.rpc("iniciar_negociacao" as any, {
        p_cliente: clienteId,
        p_veiculos: [veiculoId],
        p_prazo_entrega: null,
      });
      if (error) throw error;
    },
    onError: (e: any) => toast.error(e.message || "Não foi possível iniciar a negociação."),
  });

  const atualizar = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: { custo?: number | null; situacao?: any } }) => {
      const { error } = await supabase.from("cliente_interesses").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: onChanged,
    onError: (e: any) => toast.error(e.message || "Não foi possível atualizar."),
  });

  const remover = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("cliente_interesses").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Veículo removido.");
      onChanged();
    },
    onError: (e: any) => toast.error(e.message || "Não foi possível remover."),
  });

  async function iniciarEPedirOrcamento(veiculo: any) {
    await iniciarNegociacao.mutateAsync(veiculo.id);
    setReservado(true);
    setModalVeiculo(veiculo);
  }

  function abrirModalOrcamento(veiculo: any) {
    setReservado(false);
    setModalVeiculo(veiculo);
  }

  function concluiuOrcamento() {
    toast.success(
      reservado
        ? "Veículo reservado para este cliente e orçamento solicitado à Manutenção."
        : "Orçamento solicitado à Manutenção.",
    );
    setReservado(false);
    setModalVeiculo(null);
    chamadosAbertos.refetch();
    onChanged();
  }

  function acaoDaLinha(veiculo: any) {
    const status = veiculo?.status_veiculo;
    if (status === "DISPONIVEL") {
      return podeAgir ? (
        <Button
          className="h-11"
          disabled={iniciarNegociacao.isPending}
          onClick={() => iniciarEPedirOrcamento(veiculo)}
        >
          {iniciarNegociacao.isPending ? "Reservando…" : "Iniciar negociação e pedir orçamento"}
        </Button>
      ) : null;
    }
    if (status === "EM_NEGOCIACAO") {
      const temChamado = (chamadosAbertos.data ?? []).includes(veiculo.id);
      if (temChamado) {
        return <span className="text-sm text-muted-foreground">Orçamento em andamento com a Manutenção.</span>;
      }
      return podeAgir ? (
        <Button className="h-11" onClick={() => abrirModalOrcamento(veiculo)}>
          Solicitar orçamento
        </Button>
      ) : null;
    }
    if (status === "EM_ORCAMENTO") {
      return <span className="text-sm text-muted-foreground">Orçamento em andamento com a Manutenção.</span>;
    }
    if (status === "ORCAMENTO_CONCLUIDO") {
      return podeAgir ? (
        <Button className="h-11" asChild>
          <Link to={"/analise-preco/$id" as never} params={{ id: veiculo.id } as never}>
            Analisar preço
          </Link>
        </Button>
      ) : null;
    }
    return <span className="text-sm text-muted-foreground">{statusVeiculoLabel(status)}</span>;
  }

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="text-base font-bold text-foreground">Veículos de interesse</h2>
        <div className="text-right">
          <div className="text-sm font-bold text-foreground">Total de referência {formatBRL(total)}</div>
          <div className="text-xs text-muted-foreground">
            Valor de ata ou preço sugerido. O valor de venda é definido na Análise de preço, após o orçamento.
          </div>
        </div>
      </div>

      <div>
        <Label htmlFor="v-busca">Adicionar veículo (prefixo, placa ou modelo)</Label>
        <Input id="v-busca" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite ao menos 2 caracteres" />
        {busca.trim().length >= 2 && (
          <div className="mt-2 space-y-1">
            {(veiculos.data ?? []).length === 0 ? (
              <div className="text-sm text-muted-foreground">Nenhum veículo encontrado.</div>
            ) : (
              (veiculos.data ?? []).map((v: any) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => adicionar.mutate(v)}
                  className="flex min-h-12 w-full items-center justify-between rounded-md border border-border px-3 py-2 text-left text-sm font-medium text-foreground"
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="truncate">{veiculoRotulo(v)}</span>
                    <span className="text-xs font-normal text-muted-foreground">
                      {statusVeiculoLabel(v.status_veiculo)}
                    </span>
                  </span>
                  <Plus className="h-5 w-5 shrink-0 text-primary" />
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {itens.length === 0 ? (
        <div className="text-sm text-muted-foreground">Nenhum veículo de interesse registrado.</div>
      ) : (
        <div className="space-y-2">
          {itens.map((i: any) => (
            <div key={i.id} className="grid gap-3 rounded-md border border-border p-3 md:grid-cols-[minmax(0,2fr)_150px_170px_auto] md:items-end">
              <div className="min-w-0 space-y-2">
                <div className="truncate text-base font-semibold text-foreground">
                  {i.veiculo ? veiculoRotulo(i.veiculo) : "Veículo removido"}
                </div>
                {i.veiculo && (
                  <>
                    <div>{acaoDaLinha(i.veiculo)}</div>
                    <Link
                      to={"/veiculos/$id" as never}
                      params={{ id: i.veiculo.id } as never}
                      className="inline-block text-sm font-medium text-primary underline"
                    >
                      Abrir ficha do veículo
                    </Link>
                  </>
                )}
              </div>
              <div>
                <Label htmlFor={`custo-${i.id}`}>Valor de referência R$</Label>
                <Input
                  id={`custo-${i.id}`}
                  inputMode="decimal"
                  key={`${i.id}-${i.custo ?? ""}`}
                  defaultValue={i.custo == null ? "" : formatBRL(Number(i.custo)).replace("R$", "").trim()}
                  onBlur={(e) =>
                    atualizar.mutate({ id: i.id, patch: { custo: parseValorBR(e.target.value) } })
                  }
                />
              </div>
              <div>
                <Label htmlFor={`${uid}-situacao-${i.id}`}>Situação</Label>
                <Select
                  value={i.situacao}
                  onValueChange={(v) => atualizar.mutate({ id: i.id, patch: { situacao: v } })}
                >
                  <SelectTrigger id={`${uid}-situacao-${i.id}`}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(SITUACAO_LABEL) as InteresseSituacao[]).map((s) => (
                      <SelectItem key={s} value={s}>{SITUACAO_LABEL[s]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Remover veículo"
                onClick={() => remover.mutate(i.id)}
              >
                <Trash2 className="h-5 w-5 text-destructive" />
              </Button>
            </div>
          ))}
        </div>
      )}

      <SolicitarOrcamentoModal
        open={!!modalVeiculo}
        onOpenChange={(v) => {
          if (!v) {
            setModalVeiculo(null);
            setReservado(false);
            onChanged();
          }
        }}
        veiculos={modalVeiculo ? [modalVeiculo] : []}
        onDone={concluiuOrcamento}
      />
    </Card>
  );
}

function Acompanhamento({
  cliente,
  interacoes,
  autorId,
  onChanged,
}: {
  cliente: any;
  interacoes: any[];
  autorId: string | undefined;
  onChanged: () => void;
}) {
  const [nota, setNota] = useState("");
  const [motivo, setMotivo] = useState(cliente.motivo_perda ?? "");

  const mudarEtapa = useMutation({
    mutationFn: async (etapa: ClienteEtapa) => {
      if (etapa === "PERDIDO" && !motivo.trim()) {
        throw new Error("Informe o motivo da perda antes de marcar como perdido.");
      }
      const { error } = await supabase
        .from("clientes")
        .update({ etapa, motivo_perda: etapa === "PERDIDO" ? motivo.trim() : cliente.motivo_perda })
        .eq("id", cliente.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Etapa atualizada.");
      onChanged();
    },
    onError: (e: any) => toast.error(e.message || "Não foi possível mudar a etapa."),
  });

  const anotar = useMutation({
    mutationFn: async () => {
      if (!nota.trim()) throw new Error("Escreva a anotação.");
      const { error } = await supabase.from("cliente_interacoes").insert({
        cliente_id: cliente.id,
        autor_id: autorId ?? null,
        tipo: "CONTATO",
        texto: nota.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setNota("");
      toast.success("Registro adicionado.");
      onChanged();
    },
    onError: (e: any) => toast.error(e.message || "Não foi possível registrar."),
  });

  return (
    <Card className="space-y-4 p-5">
      <h2 className="text-base font-bold text-foreground">Acompanhamento da negociação</h2>

      <div className="flex flex-wrap gap-2">
        {ETAPAS.map((e) => (
          <Button
            key={e}
            variant={cliente.etapa === e ? "default" : "outline"}
            className="h-12"
            onClick={() => mudarEtapa.mutate(e)}
            disabled={mudarEtapa.isPending || cliente.etapa === e}
          >
            {ETAPA_LABEL[e]}
          </Button>
        ))}
      </div>

      <div>
        <Label htmlFor="motivo">Motivo da perda (obrigatório para "Perdido")</Label>
        <Input id="motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </div>

      <div>
        <Label htmlFor="nota">Registrar contato / anotação</Label>
        <Textarea id="nota" rows={3} value={nota} onChange={(e) => setNota(e.target.value)} />
        <Button className="mt-2 h-12" onClick={() => anotar.mutate()} disabled={anotar.isPending}>
          Adicionar ao histórico
        </Button>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">Histórico</h3>
        {interacoes.length === 0 ? (
          <div className="text-sm text-muted-foreground">Nenhum registro ainda.</div>
        ) : (
          interacoes.map((i: any) => (
            <div key={i.id} className="rounded-md border border-border p-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {i.tipo === "MUDANCA_ETAPA" ? "Mudança de etapa" : i.tipo === "CONTATO" ? "Contato" : "Nota"} ·{" "}
                {formatDateTime(i.created_at)}
              </div>
              <div className="text-sm text-foreground">{i.texto}</div>
            </div>
          ))
        )}
      </div>
    </Card>
  );
}

function ExcluirCliente({ cliente }: { cliente: any }) {
  const navigate = useNavigate();
  const qc = useQueryClient();

  const excluir = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("clientes").delete().eq("id", cliente.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Cadastro do cliente excluído.");
      invalidarCliente(qc);
      navigate({ to: "/clientes" });
    },
    onError: (e: any) => toast.error(e.message || "Não foi possível excluir o cliente."),
  });

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button variant="destructive" className="h-12">
          <Trash2 className="mr-2 h-5 w-5" />
          Excluir cadastro
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir o cadastro de {cliente.nome}?</AlertDialogTitle>
          <AlertDialogDescription>
            Esta ação apaga o cliente, seus veículos de interesse e todo o histórico de contatos. Não é possível desfazer.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-12">Cancelar</AlertDialogCancel>
          <AlertDialogAction
            className="h-12 bg-destructive text-destructive-foreground"
            onClick={() => excluir.mutate()}
            disabled={excluir.isPending}
          >
            Excluir definitivamente
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
