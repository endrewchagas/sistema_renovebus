import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { apagarDadosTeste } from "@/lib/limpeza-demo.functions";
import { useProfile } from "@/hooks/use-profile";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { statusVeiculoLabel } from "@/lib/veiculo-status";

export const Route = createFileRoute("/_authenticated/admin/limpeza")({
  head: () => ({
    meta: [
      { title: "Limpeza de dados de teste — Workflow de Vendas" },
      {
        name: "description",
        content:
          "Marque quais veículos são de demonstração e apague com segurança os dados de teste, preservando parâmetros e usuários.",
      },
      { property: "og:title", content: "Limpeza de dados de teste" },
      {
        property: "og:description",
        content: "Remoção controlada dos registros de demonstração do sistema.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Limpeza,
});

interface VeiculoLinha {
  id: string;
  prefixo: string;
  placa: string | null;
  modelo: string | null;
  status_veiculo: string;
  demonstracao: boolean;
}

interface Previa {
  veiculos: number;
  chamados: number;
  orcamentos: number;
  oportunidades: number;
  clientes: number;
  recebimentos: number;
  aprovacoes: number;
  anexos: number;
  auditoria: number;
  oportunidades_bloqueadas: string[];
}

interface ResultadoLimpeza {
  registros: Record<string, number>;
  arquivos: {
    previstos: number;
    encontrados?: number;
    ausentes_antes?: number;
    removidos: number;
    orfaos: Array<{ bucket: string; path: string; erro?: string }>;
    falhas: Array<{ bucket: string; path: string; erro: string }>;
  };
}

const PALAVRA = "APAGAR TESTES";

/** Traduz o erro do banco indicando tabela e restrição que bloquearam a limpeza. */
function explicarFalha(e: any): string {
  const bruto = [e?.message, e?.details, e?.hint].filter(Boolean).join(" ");
  const tabela =
    bruto.match(/on table "?([a-z_]+)"?/i)?.[1] ??
    bruto.match(/(?:update or delete on table) "?([a-z_]+)"?/i)?.[1] ??
    null;
  const constraint = bruto.match(/constraint "?([a-z_]+)"?/i)?.[1] ?? null;

  if (tabela || constraint) {
    return [
      "A limpeza foi cancelada e nada foi apagado (a operação inteira voltou atrás).",
      tabela ? `Tabela que bloqueou: ${tabela}.` : null,
      constraint ? `Restrição: ${constraint}.` : null,
      "Ainda existe registro dependente fora do conjunto de teste.",
    ]
      .filter(Boolean)
      .join(" ");
  }
  return e?.message ?? "Não foi possível apagar os dados de teste.";
}

const ROTULOS: { chave: keyof Previa; label: string }[] = [
  { chave: "veiculos", label: "Veículos" },
  { chave: "chamados", label: "Chamados" },
  { chave: "orcamentos", label: "Orçamentos" },
  { chave: "oportunidades", label: "Oportunidades" },
  { chave: "clientes", label: "Clientes" },
  { chave: "recebimentos", label: "Recebimentos" },
  { chave: "aprovacoes", label: "Aprovações" },
  { chave: "anexos", label: "Anexos" },
  { chave: "auditoria", label: "Registros de auditoria" },
];

function Limpeza() {
  const { data: profile } = useProfile();
  const isAdmin = profile?.perfil === "administrador";
  const qc = useQueryClient();

  const [busca, setBusca] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const [resumo, setResumo] = useState<ResultadoLimpeza | null>(null);
  const [falha, setFalha] = useState<string | null>(null);
  const apagarDadosTesteFn = useServerFn(apagarDadosTeste);

  const veiculos = useQuery({
    queryKey: ["limpeza-veiculos"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("veiculos")
        .select("id, prefixo, placa, modelo, status_veiculo, demonstracao")
        .order("prefixo");
      if (error) throw error;
      return (data ?? []) as VeiculoLinha[];
    },
  });

  const previa = useQuery({
    queryKey: ["limpeza-previa"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("previa_reset_demonstracao");
      if (error) throw error;
      return data as unknown as Previa;
    },
  });

  const marcar = useMutation({
    mutationFn: async ({ id, valor }: { id: string; valor: boolean }) => {
      const { error } = await supabase.rpc("marcar_veiculo_demonstracao", {
        p_veiculo: id,
        p_valor: valor,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["limpeza-veiculos"] });
      qc.invalidateQueries({ queryKey: ["limpeza-previa"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Não foi possível alterar a marcação."),
  });

  const apagar = useMutation({
    mutationFn: async () => {
      return apagarDadosTesteFn({ data: { confirmacao } });
    },
    onSuccess: (data) => {
      setResumo(data);
      setFalha(null);
      setConfirmacao("");
      qc.invalidateQueries();
      if (data.arquivos.orfaos.length > 0) {
        toast.warning("Dados de teste apagados; há arquivos órfãos para revisar.");
      } else {
        toast.success("Dados de teste apagados.");
      }
    },
    onError: (e: any) => {
      const msg = explicarFalha(e);
      setFalha(msg);
      toast.error(msg);
    },
  });

  const lista = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const todos = veiculos.data ?? [];
    if (!termo) return todos;
    return todos.filter(
      (v) =>
        v.prefixo?.toLowerCase().includes(termo) ||
        v.placa?.toLowerCase().includes(termo) ||
        v.modelo?.toLowerCase().includes(termo),
    );
  }, [veiculos.data, busca]);

  const marcados = (veiculos.data ?? []).filter((v) => v.demonstracao).length;

  async function marcarTodos(valor: boolean) {
    const alvo = lista.filter((v) => v.demonstracao !== valor);
    for (const v of alvo) {
      await marcar.mutateAsync({ id: v.id, valor });
    }
    toast.success(
      valor ? "Veículos filtrados marcados como teste." : "Marcação removida dos veículos filtrados.",
    );
  }

  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <PageHeader back title="Limpeza de dados de teste" subtitle="Acesso restrito ao Administrador" />
        <Card className="p-4 text-base text-muted-foreground">
          Somente o perfil Administrador pode marcar veículos de demonstração e apagar dados de teste.
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-8">
      <PageHeader
        back
        title="Limpeza de dados de teste"
        subtitle="Marque os veículos de demonstração e apague os registros de teste"
      />

      <Card className="flex items-start gap-3 border-destructive/40 bg-destructive/5 p-4">
        <AlertTriangle className="mt-1 size-5 shrink-0 text-destructive" />
        <p className="text-sm">
          A limpeza é <strong>irreversível</strong>. Ela apaga somente os registros ligados a veículos
          marcados como demonstração. Usuários, prazos de SLA e alçadas nunca são afetados.
        </p>
      </Card>

      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">1. Marcar veículos de demonstração</h2>
            <p className="text-sm text-muted-foreground">
              {marcados} de {veiculos.data?.length ?? 0} veículos marcados como teste.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              className="h-12 w-56"
              placeholder="Buscar prefixo, placa ou modelo"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
            <Button
              variant="outline"
              className="h-12"
              disabled={marcar.isPending}
              onClick={() => marcarTodos(true)}
            >
              Marcar filtrados
            </Button>
            <Button
              variant="outline"
              className="h-12"
              disabled={marcar.isPending}
              onClick={() => marcarTodos(false)}
            >
              Desmarcar filtrados
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          {veiculos.isLoading && <p className="text-sm text-muted-foreground">Carregando veículos…</p>}
          {!veiculos.isLoading && lista.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum veículo encontrado.</p>
          )}
          {lista.map((v) => (
            <div
              key={v.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"
            >
              <div>
                <p className="text-base font-medium">
                  {v.prefixo} {v.placa ? `· ${v.placa}` : ""}
                </p>
                <p className="text-sm text-muted-foreground">
                  {v.modelo ?? "Sem modelo"} · {statusVeiculoLabel(v.status_veiculo)}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {v.demonstracao && <Badge variant="secondary">Teste</Badge>}
                <Switch
                  checked={v.demonstracao}
                  disabled={marcar.isPending}
                  onCheckedChange={(valor) => marcar.mutate({ id: v.id, valor })}
                  aria-label={`Marcar ${v.prefixo} como demonstração`}
                />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="space-y-4 p-4">
        <div>
          <h2 className="text-lg font-semibold">2. Prévia da limpeza</h2>
          <p className="text-sm text-muted-foreground">
            Registros que serão removidos com a marcação atual.
          </p>
        </div>

        {previa.isLoading && <p className="text-sm text-muted-foreground">Calculando…</p>}
        {previa.data && (
          <>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {ROTULOS.map(({ chave, label }) => (
                <div key={chave} className="rounded-lg border p-3">
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="text-2xl font-semibold">{(previa.data as any)[chave] ?? 0}</p>
                </div>
              ))}
            </div>
            {previa.data.oportunidades_bloqueadas?.length > 0 && (
              <div className="rounded-lg border border-status-aguardando bg-status-aguardando/10 p-3 text-sm">
                Oportunidades que misturam veículo real com veículo de teste e por isso{" "}
                <strong>não serão apagadas</strong>:{" "}
                {previa.data.oportunidades_bloqueadas.join(" · ")}
              </div>
            )}
          </>
        )}
      </Card>

      <Card className="space-y-4 p-4">
        <div>
          <h2 className="text-lg font-semibold">3. Apagar dados de teste</h2>
          <p className="text-sm text-muted-foreground">
            Digite <strong>{PALAVRA}</strong> para liberar o botão.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            className="h-12 w-64"
            placeholder={PALAVRA}
            value={confirmacao}
            onChange={(e) => setConfirmacao(e.target.value)}
          />
          <Button
            variant="destructive"
            className="h-12"
            disabled={confirmacao !== PALAVRA || apagar.isPending}
            onClick={() => apagar.mutate()}
          >
            <Trash2 className="mr-2 size-4" />
            {apagar.isPending ? "Apagando…" : "Apagar dados de teste"}
          </Button>
        </div>

        {falha && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
            <p className="font-medium text-destructive">A limpeza não foi concluída</p>
            <p>{falha}</p>
          </div>
        )}

        {resumo && (
          <div className="space-y-3 rounded-lg border bg-muted/40 p-3 text-sm">
            <div>
              <p className="font-medium">Registros removidos nesta execução</p>
              <p>
                {Object.entries(resumo.registros)
                  .map(([k, v]) => `${k}: ${v}`)
                  .join(" · ")}
              </p>
            </div>
            <div>
              <p className="font-medium">Arquivos no storage</p>
              <p>
                Previsto: {resumo.arquivos.previstos} · Encontrados antes: {resumo.arquivos.encontrados ?? 0} ·
                Removidos confirmados: {resumo.arquivos.removidos} · Órfãos: {resumo.arquivos.orfaos.length}
              </p>
              {(resumo.arquivos.ausentes_antes ?? 0) > 0 && (
                <p className="text-muted-foreground">
                  Já ausentes antes da remoção: {resumo.arquivos.ausentes_antes}
                </p>
              )}
            </div>
            {resumo.arquivos.orfaos.length > 0 && (
              <div className="rounded-lg border border-status-aguardando bg-status-aguardando/10 p-3">
                <p className="font-medium">Arquivos que sobraram no storage</p>
                <ul className="mt-2 max-h-48 space-y-1 overflow-auto text-xs">
                  {resumo.arquivos.orfaos.map((arquivo) => (
                    <li key={`${arquivo.bucket}/${arquivo.path}`} className="break-all">
                      {arquivo.bucket}/{arquivo.path}
                      {arquivo.erro ? ` — ${arquivo.erro}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
