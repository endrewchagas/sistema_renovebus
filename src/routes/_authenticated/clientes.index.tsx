import { createFileRoute, Link } from "@tanstack/react-router";
import { useId, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useProfile } from "@/hooks/use-profile";
import {
  ETAPAS,
  ETAPA_LABEL,
  UFS,
  apenasDigitos,
  ehGestao,
  etapaClasse,
  mascararDocumento,
  podeUsarClientes,
  type ClienteEtapa,
} from "@/lib/clientes";
import { formatBRL, formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Plus, Search, Users } from "lucide-react";

export const Route = createFileRoute("/_authenticated/clientes/")({
  head: () => ({
    meta: [
      { title: "Clientes — Workflow de Vendas" },
      {
        name: "description",
        content: "Carteira de clientes do Comercial com veículos de interesse e etapa da negociação.",
      },
      { property: "og:title", content: "Clientes" },
      { property: "og:description", content: "Cadastro e acompanhamento da prospecção de clientes." },
    ],
  }),
  component: ClientesLista,
});

interface LinhaCliente {
  id: string;
  nome: string;
  tipo_cliente: string;
  documento: string | null;
  telefone: string | null;
  email: string | null;
  uf: string | null;
  etapa: ClienteEtapa;
  vendedor_id: string | null;
  updated_at: string;
  vendedor: { nome: string | null; nome_completo: string | null } | null;
  cliente_interesses: { custo: number | null }[];
}

function ClientesLista() {
  const uid = useId();
  const { data: profile } = useProfile();
  const gestao = ehGestao(profile?.perfil);
  const autorizado = podeUsarClientes(profile?.perfil);

  const [busca, setBusca] = useState("");
  const [etapa, setEtapa] = useState<string>("__todas__");
  const [uf, setUf] = useState<string>("__todas__");
  const [vendedor, setVendedor] = useState<string>("__todos__");

  const vendedores = useQuery({
    queryKey: ["clientes", "vendedores"],
    enabled: autorizado && gestao,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("id, nome, nome_completo, perfil")
        .in("perfil", ["comercial", "gerente_comercial"])
        .eq("ativo", true)
        .order("nome");
      return data ?? [];
    },
  });

  const q = useQuery({
    queryKey: ["clientes", "lista", { busca, etapa, uf, vendedor }],
    enabled: autorizado,
    queryFn: async () => {
      let query = supabase
        .from("clientes")
        .select(
          "id, nome, tipo_cliente, documento, telefone, email, uf, etapa, vendedor_id, updated_at, vendedor:profiles!clientes_vendedor_id_fkey(nome, nome_completo), cliente_interesses(custo)",
        )
        .order("updated_at", { ascending: false })
        .limit(300);

      if (etapa !== "__todas__") query = query.eq("etapa", etapa as never);
      if (uf !== "__todas__") query = query.eq("uf", uf);
      if (gestao && vendedor !== "__todos__") query = query.eq("vendedor_id", vendedor);

      const termo = busca.trim();
      if (termo) {
        const digitos = apenasDigitos(termo);
        const partes = [
          `nome.ilike.%${termo}%`,
          `email.ilike.%${termo}%`,
          digitos ? `documento.ilike.%${digitos}%` : null,
          digitos ? `telefone.ilike.%${digitos}%` : null,
        ].filter(Boolean);
        query = query.or(partes.join(","));
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as LinhaCliente[];
    },
  });

  const linhas = q.data ?? [];
  const totalCarteira = useMemo(
    () =>
      linhas.reduce(
        (acc, c) => acc + c.cliente_interesses.reduce((s, i) => s + Number(i.custo ?? 0), 0),
        0,
      ),
    [linhas],
  );

  if (!autorizado) {
    return (
      <div>
        <PageHeader title="Clientes" subtitle="Carteira comercial" />
        <Card className="p-6 text-sm text-muted-foreground">
          Esta área é exclusiva dos perfis Comercial, Gerente Comercial, Diretoria e Administrador.
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Clientes"
        subtitle={gestao ? "Toda a carteira comercial" : "Sua carteira de clientes"}
        actions={
          q.isLoading || linhas.length === 0 ? undefined : (
            <Link to={"/clientes/novo" as never}>
              <Button className="h-12">
                <Plus className="mr-2 h-5 w-5" /> Novo cliente
              </Button>
            </Link>
          )
        }
      />

      <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <Label htmlFor="busca">Buscar</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="busca"
              className="pl-9"
              placeholder="Nome, CPF/CNPJ, telefone ou e-mail"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
        </div>
        <div>
          <Label htmlFor={`${uid}-etapa`}>Etapa</Label>
          <Select value={etapa} onValueChange={setEtapa}>
            <SelectTrigger id={`${uid}-etapa`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__todas__">Todas</SelectItem>
              {ETAPAS.map((e) => (
                <SelectItem key={e} value={e}>{ETAPA_LABEL[e]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label htmlFor={`${uid}-uf`}>UF</Label>
          <Select value={uf} onValueChange={setUf}>
            <SelectTrigger id={`${uid}-uf`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__todas__">Todas</SelectItem>
              {UFS.map((u) => (
                <SelectItem key={u} value={u}>{u}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {gestao && (
          <div className="lg:col-span-2">
            <Label htmlFor={`${uid}-vendedor`}>Vendedor</Label>
            <Select value={vendedor} onValueChange={setVendedor}>
              <SelectTrigger id={`${uid}-vendedor`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__todos__">Todos</SelectItem>
                {(vendedores.data ?? []).map((v: any) => (
                  <SelectItem key={v.id} value={v.id}>
                    {v.nome_completo || v.nome || "Sem nome"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </Card>

      {q.isLoading ? (
        <Card className="p-6 text-sm text-muted-foreground">Carregando clientes…</Card>
      ) : linhas.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 p-10 text-center">
          <Users className="h-10 w-10 text-muted-foreground" />
          <div className="text-base font-semibold text-foreground">Nenhum cliente encontrado</div>
          <p className="max-w-sm text-sm text-muted-foreground">
            Cadastre o cliente para registrar os veículos de interesse e acompanhar a negociação.
          </p>
          <Link to={"/clientes/novo" as never}>
            <Button className="h-12"><Plus className="mr-2 h-5 w-5" /> Novo cliente</Button>
          </Link>
        </Card>
      ) : (
        <>
          <div className="mb-2 text-sm text-muted-foreground">
            {linhas.length} cliente(s) · Interesse total {formatBRL(totalCarteira)}
          </div>
          <div className="space-y-2">
            {linhas.map((c) => {
              const total = c.cliente_interesses.reduce((s, i) => s + Number(i.custo ?? 0), 0);
              return (
                <Link key={c.id} to={"/clientes/$id" as never} params={{ id: c.id } as never}>
                  <Card className="grid gap-2 p-4 transition-colors hover:bg-muted/60 md:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_auto]">
                    <div className="min-w-0">
                      <div className="truncate text-base font-bold text-foreground">{c.nome}</div>
                      <div className="truncate text-sm text-muted-foreground">
                        {c.documento ? mascararDocumento(c.documento) : "Sem documento"}
                        {c.uf ? ` · ${c.uf}` : ""}
                        {c.tipo_cliente ? ` · ${c.tipo_cliente}` : ""}
                      </div>
                    </div>
                    <div className="min-w-0 text-sm text-muted-foreground">
                      <div className="truncate">{c.telefone || "Sem telefone"}</div>
                      <div className="truncate">{c.email || "Sem e-mail"}</div>
                      <div className="truncate">
                        Vendedor: {c.vendedor?.nome_completo || c.vendedor?.nome || "—"}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 md:justify-end">
                      <span
                        className={cn(
                          "rounded-md px-2 py-1 text-xs font-bold uppercase tracking-wide",
                          etapaClasse(c.etapa),
                        )}
                      >
                        {ETAPA_LABEL[c.etapa]}
                      </span>
                      <div className="text-right">
                        <div className="text-sm font-bold text-foreground">{formatBRL(total)}</div>
                        <div className="text-xs text-muted-foreground">
                          {c.cliente_interesses.length} veículo(s) · {formatDate(c.updated_at)}
                        </div>
                      </div>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
