import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useId, useState } from "react";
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
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  UFS,
  apenasDigitos,
  documentoValidoPorTipo,
  ERRO_DOCUMENTO_DUPLICADO,
  emailValido,
  erroDocumento,
  mascaraDocumento,
  mascaraTelefone,
  podeUsarClientes,
} from "@/lib/clientes";

export const Route = createFileRoute("/_authenticated/clientes/novo")({
  head: () => ({
    meta: [
      { title: "Novo cliente — Workflow de Vendas" },
      { name: "description", content: "Cadastre o cliente para iniciar a prospecção comercial." },
      { property: "og:title", content: "Novo cliente" },
      { property: "og:description", content: "Cadastro de cliente para prospecção de venda de veículos." },
    ],
  }),
  component: NovoCliente,
});

function NovoCliente() {
  const uid = useId();
  const { data: profile } = useProfile();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const nomeVendedor = useNomeVendedorLogado();
  const autorizado = podeUsarClientes(profile?.perfil);

  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<"PF" | "PJ">("PF");
  const [documento, setDocumento] = useState("");
  const [telefone, setTelefone] = useState("");
  const [email, setEmail] = useState("");
  const [uf, setUf] = useState<string>("");
  const [origem, setOrigem] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!nome.trim()) return toast.error("Informe o nome do cliente.");
    if (!documentoValidoPorTipo(documento, tipo)) return toast.error(erroDocumento(tipo));
    if (!emailValido(email)) return toast.error("E-mail inválido.");

    setSalvando(true);
    try {
      const doc = apenasDigitos(documento) || null;

      const { data, error } = await supabase
        .from("clientes")
        .insert({
          nome: nome.trim(),
          tipo_cliente: tipo,
          documento: doc,
          telefone: apenasDigitos(telefone) || null,
          email: email.trim() || null,
          uf: uf || null,
          origem: origem.trim() || null,
          observacoes: observacoes.trim() || null,
          vendedor_id: profile?.id ?? null,
          criado_por: profile?.id ?? null,
        })
        .select("id")
        .single();
      if (error) throw error;

      await qc.invalidateQueries({ queryKey: ["clientes"] });
      toast.success("Cliente cadastrado.");
      navigate({ to: "/clientes/$id" as never, params: { id: data.id } as never });
    } catch (err: any) {
      if (err?.code === "23505") toast.error(ERRO_DOCUMENTO_DUPLICADO);
      else toast.error(err.message || "Não foi possível salvar o cliente.");
    } finally {
      setSalvando(false);
    }
  }

  if (!autorizado) {
    return (
      <div>
        <PageHeader title="Novo cliente" back fallbackTo="/clientes" />
        <Card className="p-6 text-sm text-muted-foreground">
          Apenas os perfis comerciais podem cadastrar clientes.
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Novo cliente" subtitle="Dados de contato e prospecção" back fallbackTo="/clientes" />
      <form onSubmit={salvar}>
        <Card className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="nome">Cliente</Label>
            <Input id="nome" value={nome} onChange={(e) => setNome(e.target.value)} required />
          </div>
          <div>
            <Label htmlFor={`${uid}-tipo`}>Tipo</Label>
            <Select value={tipo} onValueChange={(v) => setTipo(v as "PF" | "PJ")}>
              <SelectTrigger id={`${uid}-tipo`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="PF">Pessoa física</SelectItem>
                <SelectItem value="PJ">Pessoa jurídica</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="doc">CPF / CNPJ</Label>
            <Input
              id="doc"
              inputMode="numeric"
              value={mascaraDocumento(documento)}
              onChange={(e) => setDocumento(apenasDigitos(e.target.value).slice(0, 14))}
              placeholder="000.000.000-00"
            />
          </div>
          <div>
            <Label htmlFor="tel">Telefone</Label>
            <Input
              id="tel"
              inputMode="tel"
              value={mascaraTelefone(telefone)}
              onChange={(e) => setTelefone(apenasDigitos(e.target.value).slice(0, 11))}
              placeholder="(00) 00000-0000"
            />
          </div>
          <div>
            <Label htmlFor="email">E-mail</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <Label htmlFor={`${uid}-uf`}>UF de entrega</Label>
            <Select value={uf} onValueChange={setUf}>
              <SelectTrigger id={`${uid}-uf`}><SelectValue placeholder="Selecione" /></SelectTrigger>
              <SelectContent>
                {UFS.map((u) => (
                  <SelectItem key={u} value={u}>{u}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="origem">Origem do contato</Label>
            <Input id="origem" value={origem} onChange={(e) => setOrigem(e.target.value)} placeholder="Indicação, site, telefone…" />
          </div>
          <div className="sm:col-span-2">
            <span className="block text-xs font-medium text-muted-foreground">Vendedor responsável</span>
            <div className="text-base font-medium text-foreground">{nomeVendedor}</div>
            <p className="mt-1 text-xs text-muted-foreground">
              O cliente fica vinculado ao usuário logado.
            </p>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="obs">Observações</Label>
            <Textarea id="obs" value={observacoes} onChange={(e) => setObservacoes(e.target.value)} rows={3} />
          </div>
          <div className="sm:col-span-2 text-sm text-muted-foreground">
            Os veículos de interesse são adicionados na próxima tela.
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" className="h-12 w-full sm:w-auto" disabled={salvando}>
              {salvando ? "Salvando…" : "Cadastrar cliente"}
            </Button>
          </div>
        </Card>
      </form>
    </div>
  );
}
