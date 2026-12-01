import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useProfile } from "@/hooks/use-profile";
import { formatDate } from "@/lib/format";
import { BellRing } from "lucide-react";
import {
  SEMAFORO_PRAZO_CLASSE,
  SITUACAO_TRANSFERENCIA_LABEL,
  criticidade,
  diasRestantes,
  semaforoPrazo,
  textoDiasRestantes,
} from "@/lib/transferencia";
import { invalidarProcesso } from "@/lib/invalidar";

export const Route = createFileRoute("/_authenticated/transferencias")({
  head: () => ({
    meta: [
      { title: "Transferências de propriedade — Workflow de Vendas" },
      {
        name: "description",
        content:
          "Acompanhamento do prazo legal de 30 dias para transferência de propriedade dos veículos entregues.",
      },
      { property: "og:title", content: "Transferências de propriedade" },
      {
        property: "og:description",
        content: "Painel de gestão do prazo legal de transferência dos veículos vendidos.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: TransferenciasPage,
});

const PERFIS_PERMITIDOS = ["comercial", "gerente_comercial", "diretoria", "administrador"];

function TransferenciasPage() {
  const qc = useQueryClient();
  const { data: profile, isLoading: carregandoPerfil } = useProfile();
  const permitido = !!profile?.perfil && PERFIS_PERMITIDOS.includes(profile.perfil);
  const [notificando, setNotificando] = useState(false);

  const q = useQuery({
    queryKey: ["transferencias"],
    enabled: permitido,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chamado_transferencia_info")
        .select(
          "chamado_id,veiculo_id,oportunidade_id,data_entrega,prazo_limite,situacao,data_transferencia,responsavel_transferencia,updated_at,veiculo:veiculos!chamado_transferencia_info_veiculo_id_fkey(prefixo_frota,prefixo,placa,modelo),oportunidade:oportunidades!chamado_transferencia_info_oportunidade_id_fkey(codigo,cliente_nome)",
        );
      if (error) throw error;
      return data ?? [];
    },
  });

  const linhas = useMemo(() => {
    const rows = (q.data ?? []) as any[];
    return rows
      .map((r) => {
        const dias = diasRestantes(r.prazo_limite);
        return { ...r, dias, ordem: criticidade(r.situacao, dias) };
      })
      .sort((a, b) => a.ordem - b.ordem || (a.dias ?? 0) - (b.dias ?? 0));
  }, [q.data]);

  const indicadores = useMemo(() => {
    const rows = linhas;
    const emAcompanhamento = rows.filter((r) => r.situacao === "EM_ACOMPANHAMENTO").length;
    const atrasados = rows.filter((r) => r.situacao === "EM_ATRASO").length;
    const juridico = rows.filter((r) => r.situacao === "TRATATIVA_JURIDICA").length;

    const limite = new Date();
    limite.setMonth(limite.getMonth() - 12);
    const transferidos12m = rows.filter(
      (r) =>
        r.situacao === "TRANSFERIDO" &&
        r.data_transferencia &&
        new Date(`${r.data_transferencia}T00:00:00`) >= limite,
    );
    const noPrazo = transferidos12m.filter(
      (r) =>
        new Date(`${r.data_transferencia}T00:00:00`) <= new Date(`${r.prazo_limite}T00:00:00`),
    );
    const prazos = rows
      .filter((r) => r.data_transferencia && r.data_entrega)
      .map(
        (r) =>
          (new Date(`${r.data_transferencia}T00:00:00`).getTime() -
            new Date(`${r.data_entrega}T00:00:00`).getTime()) /
          86_400_000,
      );

    return {
      emAcompanhamento,
      atrasados,
      juridico,
      pctPrazo: transferidos12m.length
        ? (noPrazo.length / transferidos12m.length) * 100
        : null,
      medio: prazos.length ? prazos.reduce((s, n) => s + n, 0) / prazos.length : null,
    };
  }, [linhas]);

  async function notificarEmLote() {
    const alvos = linhas.filter(
      (r) => r.situacao === "EM_ATRASO" || r.situacao === "TRATATIVA_JURIDICA",
    );
    if (alvos.length === 0) return toast.info("Nenhum comprador em atraso.");
    setNotificando(true);
    const { error } = await supabase.rpc("processar_alertas_transferencia" as never);
    setNotificando(false);
    if (error) return toast.error(error.message);
    toast.success(`Cobrança registrada para ${alvos.length} comprador(es) em atraso.`);
    invalidarProcesso(qc);
  }

  if (carregandoPerfil) {
    return (
      <div className="space-y-4">
        <PageHeader title="Transferências de propriedade" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!permitido) {
    return (
      <div className="space-y-4">
        <PageHeader title="Transferências de propriedade" back />
        <Card className="p-4 text-sm text-muted-foreground">
          Este painel é restrito ao Comercial, à Gerência e à Diretoria.
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Transferências de propriedade"
        subtitle="Prazo legal de 30 dias após a entrega. Os veículos mais críticos aparecem primeiro."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Indicador label="Em acompanhamento" valor={String(indicadores.emAcompanhamento)} />
        <Indicador
          label="Transferidos no prazo (12 meses)"
          valor={indicadores.pctPrazo === null ? "—" : `${indicadores.pctPrazo.toFixed(0)}%`}
        />
        <Indicador label="Em atraso" valor={String(indicadores.atrasados)} destaque={indicadores.atrasados > 0} />
        <Indicador
          label="Tratativa jurídica"
          valor={String(indicadores.juridico)}
          destaque={indicadores.juridico > 0}
        />
        <Indicador
          label="Prazo médio de transferência"
          valor={indicadores.medio === null ? "—" : `${indicadores.medio.toFixed(0)} dias`}
        />
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold">Veículos entregues em acompanhamento</h2>
          <Button className="h-12" disabled={notificando} onClick={notificarEmLote}>
            <BellRing className="mr-2 h-5 w-5" aria-hidden />
            {notificando ? "Notificando…" : "Notificar compradores em atraso"}
          </Button>
        </div>

        {q.isLoading ? (
          <Skeleton className="mt-4 h-48 w-full" />
        ) : linhas.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            Nenhum veículo entregue com transferência em acompanhamento.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="py-2 pr-3">Veículo</th>
                  <th className="py-2 pr-3">Comprador</th>
                  <th className="py-2 pr-3">Oportunidade</th>
                  <th className="py-2 pr-3">Entrega</th>
                  <th className="py-2 pr-3">Prazo limite</th>
                  <th className="py-2 pr-3">Dias</th>
                  <th className="py-2 pr-3">Situação</th>
                  <th className="py-2">Último contato</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((r) => (
                  <tr key={r.chamado_id} className="border-b border-border/60">
                    <td className="py-3 pr-3">
                      <Link
                        to={"/chamados/$id" as never}
                        params={{ id: r.chamado_id } as never}
                        className="font-semibold text-primary hover:underline"
                      >
                        {[r.veiculo?.prefixo_frota ?? r.veiculo?.prefixo, r.veiculo?.placa]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </Link>
                      <div className="text-xs text-muted-foreground">{r.veiculo?.modelo ?? "—"}</div>
                    </td>
                    <td className="py-3 pr-3">
                      {r.responsavel_transferencia || r.oportunidade?.cliente_nome || "—"}
                    </td>
                    <td className="py-3 pr-3">{r.oportunidade?.codigo ?? "—"}</td>
                    <td className="py-3 pr-3 tabular-nums">{formatDate(r.data_entrega)}</td>
                    <td className="py-3 pr-3 font-semibold tabular-nums">
                      {formatDate(r.prazo_limite)}
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex rounded-md px-2 py-1 text-xs font-bold ${
                          SEMAFORO_PRAZO_CLASSE[
                            r.situacao === "TRANSFERIDO" ? "ok" : semaforoPrazo(r.dias)
                          ]
                        }`}
                      >
                        {r.situacao === "TRANSFERIDO"
                          ? "concluído"
                          : textoDiasRestantes(r.dias)}
                      </span>
                    </td>
                    <td className="py-3 pr-3">
                      {SITUACAO_TRANSFERENCIA_LABEL[r.situacao] ?? r.situacao}
                    </td>
                    <td className="py-3 text-muted-foreground tabular-nums">
                      {formatDate(r.updated_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function Indicador({
  label,
  valor,
  destaque,
}: {
  label: string;
  valor: string;
  destaque?: boolean;
}) {
  return (
    <Card className="p-4">
      <div className="text-xs font-bold uppercase text-muted-foreground">{label}</div>
      <div
        className={`mt-1 text-3xl font-black tabular-nums ${destaque ? "text-destructive" : ""}`}
      >
        {valor}
      </div>
    </Card>
  );
}
