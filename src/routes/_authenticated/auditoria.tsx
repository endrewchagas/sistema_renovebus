import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/use-profile";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import { ACAO_LABEL, ENTIDADE_LABEL } from "@/lib/auditoria-labels";

export const Route = createFileRoute("/_authenticated/auditoria")({
  head: () => ({
    meta: [
      { title: "Auditoria — Workflow de Vendas" },
      {
        name: "description",
        content:
          "Histórico completo de alterações de status, criações, anexos e decisões, com filtros e exportação CSV.",
      },
      { property: "og:title", content: "Auditoria" },
      { property: "og:description", content: "Trilha de auditoria do sistema de vendas de veículos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Auditoria,
});





function hoje() {
  return new Date().toISOString().slice(0, 10);
}
function trintaDiasAtras() {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return d.toISOString().slice(0, 10);
}

function Auditoria() {
  const { data: profile } = useProfile();
  const permitido = profile?.perfil === "administrador" || profile?.perfil === "consulta";

  const [de, setDe] = useState(trintaDiasAtras());
  const [ate, setAte] = useState(hoje());
  const [usuarioId, setUsuarioId] = useState("");
  const [veiculoId, setVeiculoId] = useState("");
  const [oportunidadeId, setOportunidadeId] = useState("");
  const [acao, setAcao] = useState("");

  const usuarios = useQuery({
    queryKey: ["auditoria", "usuarios"],
    enabled: permitido,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("id,nome,nome_completo")
        .order("nome_completo");
      return data ?? [];
    },
  });

  const veiculos = useQuery({
    queryKey: ["auditoria", "veiculos"],
    enabled: permitido,
    queryFn: async () => {
      const { data } = await supabase
        .from("veiculos")
        .select("id,prefixo_frota,prefixo,placa")
        .order("prefixo_frota", { nullsFirst: false })
        .limit(1000);
      return data ?? [];
    },
  });

  const oportunidades = useQuery({
    queryKey: ["auditoria", "oportunidades"],
    enabled: permitido,
    queryFn: async () => {
      const { data } = await supabase
        .from("oportunidades")
        .select("id,codigo,cliente_nome")
        .order("criado_em", { ascending: false })
        .limit(1000);
      return data ?? [];
    },
  });

  const registros = useQuery({
    queryKey: ["auditoria", { de, ate, usuarioId, veiculoId, oportunidadeId, acao }],
    enabled: permitido,
    queryFn: async () => {
      const idsVeiculo = async (vid: string) => {
        const [ch, la, ap] = await Promise.all([
          supabase.from("chamados").select("id").eq("veiculo_id", vid),
          supabase.from("orcamentos").select("id").eq("veiculo_id", vid),
          supabase.from("aprovacoes").select("id").eq("veiculo_id", vid),
        ]);
        return [
          vid,
          ...(ch.data ?? []).map((r: any) => r.id),
          ...(la.data ?? []).map((r: any) => r.id),
          ...(ap.data ?? []).map((r: any) => r.id),
        ];
      };

      let ids: string[] | null = null;
      if (veiculoId) ids = await idsVeiculo(veiculoId);

      if (oportunidadeId) {
        const [ov, ch, ap] = await Promise.all([
          supabase.from("oportunidade_veiculos").select("veiculo_id").eq("oportunidade_id", oportunidadeId),
          supabase.from("chamados").select("id").eq("oportunidade_id", oportunidadeId),
          supabase.from("aprovacoes").select("id").eq("oportunidade_id", oportunidadeId),
        ]);
        const veiculosDoLote = (ov.data ?? []).map((r: any) => r.veiculo_id as string);
        const porVeiculo = (await Promise.all(veiculosDoLote.map(idsVeiculo))).flat();
        const idsOp = [
          oportunidadeId,
          ...(ch.data ?? []).map((r: any) => r.id),
          ...(ap.data ?? []).map((r: any) => r.id),
          ...porVeiculo,
        ];
        ids = ids ? ids.filter((i) => idsOp.includes(i)) : idsOp;
      }

      let query = supabase
        .from("historico_auditoria")
        .select(
          "id,entidade_tipo,entidade_id,acao,campo_alterado,valor_anterior,valor_novo,criado_em,usuario:profiles!historico_auditoria_usuario_profiles_fkey(nome,nome_completo)",
        )
        .gte("criado_em", `${de}T00:00:00`)
        .lte("criado_em", `${ate}T23:59:59`)
        .order("criado_em", { ascending: false })
        .limit(1000);

      if (usuarioId) query = query.eq("usuario_id", usuarioId);
      if (acao) query = query.eq("acao", acao);
      if (ids) query = query.in("entidade_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);


      const { data, error } = await query;
      if (error) throw error;
      return data ?? [];
    },
  });

  const linhas = useMemo(() => registros.data ?? [], [registros.data]);

  function exportarCsv() {
    const head = [
      "Data/hora",
      "Usuário",
      "Entidade",
      "ID da entidade",
      "Ação",
      "Campo",
      "Valor anterior",
      "Valor novo",
    ];
    const escape = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const body = linhas.map((r: any) =>
      [
        formatDateTime(r.criado_em),
        r.usuario?.nome_completo ?? r.usuario?.nome ?? "Sistema",
        ENTIDADE_LABEL[r.entidade_tipo] ?? r.entidade_tipo,
        r.entidade_id,
        ACAO_LABEL[r.acao] ?? r.acao,
        r.campo_alterado ?? "",
        r.valor_anterior ?? "",
        r.valor_novo ?? "",
      ]
        .map(escape)
        .join(";"),
    );
    const csv = "\uFEFF" + [head.map(escape).join(";"), ...body].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `auditoria_${de}_a_${ate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!permitido) {
    return (
      <Card className="p-6 text-sm text-muted-foreground">
        A tela de auditoria é restrita aos perfis Administrador e Consulta.
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Auditoria"
        subtitle="Todas as alterações de status, criações, anexos e decisões registradas no sistema."
        back
        fallbackTo="/acompanhamento"
      />

      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <div>
          <Label htmlFor="de">De</Label>
          <Input id="de" type="date" className="h-12" value={de} onChange={(e) => setDe(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="ate">Até</Label>
          <Input id="ate" type="date" className="h-12" value={ate} onChange={(e) => setAte(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="usuario">Usuário</Label>
          <select
            id="usuario"
            className="h-12 w-full rounded-md border border-input bg-background px-3 text-base"
            value={usuarioId}
            onChange={(e) => setUsuarioId(e.target.value)}
          >
            <option value="">Todos</option>
            {(usuarios.data ?? []).map((u: any) => (
              <option key={u.id} value={u.id}>
                {u.nome_completo ?? u.nome ?? u.id}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="veiculo">Veículo</Label>
          <select
            id="veiculo"
            className="h-12 w-full rounded-md border border-input bg-background px-3 text-base"
            value={veiculoId}
            onChange={(e) => setVeiculoId(e.target.value)}
          >
            <option value="">Todos</option>
            {(veiculos.data ?? []).map((v: any) => (
              <option key={v.id} value={v.id}>
                {[v.prefixo_frota ?? v.prefixo, v.placa].filter(Boolean).join(" · ") || v.id}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="oportunidade">Oportunidade</Label>
          <select
            id="oportunidade"
            className="h-12 w-full rounded-md border border-input bg-background px-3 text-base"
            value={oportunidadeId}
            onChange={(e) => setOportunidadeId(e.target.value)}
          >
            <option value="">Todas</option>
            {(oportunidades.data ?? []).map((o: any) => (
              <option key={o.id} value={o.id}>
                {[o.codigo, o.cliente_nome].filter(Boolean).join(" · ") || o.id}
              </option>
            ))}
          </select>
        </div>
        <div>
          <Label htmlFor="acao">Tipo de ação</Label>
          <select
            id="acao"
            className="h-12 w-full rounded-md border border-input bg-background px-3 text-base"
            value={acao}
            onChange={(e) => setAcao(e.target.value)}
          >
            <option value="">Todas</option>
            {Object.entries(ACAO_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">
          {registros.isLoading ? "Carregando…" : `${linhas.length} registro(s)`}
        </span>
        <Button className="h-12" onClick={exportarCsv} disabled={linhas.length === 0}>
          <Download className="mr-2 h-4 w-4" /> Exportar CSV
        </Button>
      </div>

      {registros.isLoading ? (
        <Skeleton className="h-72" />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[840px] text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Data/hora</th>
                <th className="px-3 py-2">Usuário</th>
                <th className="px-3 py-2">Entidade</th>
                <th className="px-3 py-2">Ação</th>
                <th className="px-3 py-2">Campo</th>
                <th className="px-3 py-2">De</th>
                <th className="px-3 py-2">Para</th>
              </tr>
            </thead>
            <tbody>
              {linhas.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                    Nenhum registro no período e filtros selecionados.
                  </td>
                </tr>
              )}
              {linhas.map((r: any) => (
                <tr key={r.id} className="border-t border-border align-top">
                  <td className="px-3 py-2 tabular-nums">{formatDateTime(r.criado_em)}</td>
                  <td className="px-3 py-2">
                    {r.usuario?.nome_completo ?? r.usuario?.nome ?? "Sistema"}
                  </td>
                  <td className="px-3 py-2">{ENTIDADE_LABEL[r.entidade_tipo] ?? r.entidade_tipo}</td>
                  <td className="px-3 py-2">{ACAO_LABEL[r.acao] ?? r.acao}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.campo_alterado ?? "—"}</td>
                  <td className="px-3 py-2 text-muted-foreground">{r.valor_anterior ?? "—"}</td>
                  <td className="px-3 py-2 font-medium">{r.valor_novo ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
