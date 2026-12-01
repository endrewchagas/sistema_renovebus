import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CheckCircle2, XCircle, AlertTriangle } from "lucide-react";
import { PERFIL_LABEL, type Perfil } from "@/lib/perfis";
import { TODOS_PERFIS } from "@/lib/acessos";

export const Route = createFileRoute("/_authenticated/admin/prontidao")({
  head: () => ({
    meta: [
      { title: "Prontidão para operar — Workflow de Vendas" },
      { name: "description", content: "Verificação dos requisitos mínimos antes de liberar o sistema para uso real." },
      { property: "og:title", content: "Prontidão para operar" },
      { property: "og:description", content: "Checagem de usuários, alçadas, prazos e dados de teste." },
    ],
  }),
  component: ProntidaoPage,
});

const PAINEIS: { rotulo: string; rota: string }[] = [
  { rotulo: "Painel comercial", rota: "/minha-carteira" },
  { rotulo: "Painel manutenção", rota: "/minha-fila/manutencao" },
  { rotulo: "Painel documentação", rota: "/minha-fila/documentacao" },
  { rotulo: "Painel multas", rota: "/minha-fila/multas" },
  { rotulo: "Painel financeiro", rota: "/minha-fila/financeiro" },
];

const TIPOS_SLA = [
  "ORCAMENTO",
  "DOCUMENTACAO",
  "MULTAS_DEBITOS",
  "FINANCEIRO",
  "CONTRATO",
  "PREPARACAO",
  "NOTA_FISCAL",
  "ENTREGA",
  "ENTREGA_POSVENDA",
];

interface Item {
  titulo: string;
  ok: boolean;
  detalhe: string;
  aviso?: boolean;
}

function ProntidaoPage() {
  const q = useQuery({
    queryKey: ["prontidao"],
    queryFn: async (): Promise<Item[]> => {
      const [perfis, alcadas, slas, demo] = await Promise.all([
        supabase.from("profiles").select("perfil").eq("ativo", true),
        supabase.from("config_alcadas").select("nivel, desconto_maximo_percentual"),
        supabase.from("config_sla").select("tipo_chamado, prazo_horas"),
        supabase.from("veiculos").select("id", { count: "exact", head: true }).eq("demonstracao", true),
      ]);

      // Tipos de chamado realmente em uso na base, para apontar SLA não parametrizado.
      const emUso = await supabase.from("chamados").select("tipo");
      if (emUso.error) throw emUso.error;

      if (perfis.error) throw perfis.error;
      if (alcadas.error) throw alcadas.error;
      if (slas.error) throw slas.error;

      const ativos = new Set((perfis.data ?? []).map((p) => p.perfil as Perfil));
      const faltamPerfis = TODOS_PERFIS.filter((p) => !ativos.has(p));

      const niveis = new Set((alcadas.data ?? []).map((a) => a.nivel));
      const faltamNiveis = ["COMERCIAL", "GERENTE_COMERCIAL", "DIRETORIA"].filter((n) => !niveis.has(n));

      const tiposConfig = new Set((slas.data ?? []).filter((s) => (s.prazo_horas ?? 0) > 0).map((s) => s.tipo_chamado));
      const faltamSla = TIPOS_SLA.filter((t) => !tiposConfig.has(t as never));

      const tiposComLinha = new Set((slas.data ?? []).map((s) => s.tipo_chamado as string));
      const tiposEmUso = Array.from(new Set((emUso.data ?? []).map((c) => c.tipo as string)));
      const emUsoSemSla = tiposEmUso.filter((t) => !tiposComLinha.has(t));

      const qtdDemo = demo.count ?? 0;

      return [
        {
          titulo: "Usuário ativo em cada um dos 9 perfis",
          ok: faltamPerfis.length === 0,
          detalhe:
            faltamPerfis.length === 0
              ? "Todos os perfis têm ao menos um usuário ativo."
              : `Sem usuário ativo em: ${faltamPerfis.map((p) => PERFIL_LABEL[p]).join(", ")}.`,
        },
        {
          titulo: "Alçadas de desconto parametrizadas",
          ok: faltamNiveis.length === 0,
          detalhe:
            faltamNiveis.length === 0
              ? "Comercial, Gerente Comercial e Diretoria com limite definido."
              : `Faltam os níveis: ${faltamNiveis.join(", ")}.`,
        },
        {
          titulo: "Prazos de SLA nos 9 tipos de chamado",
          ok: faltamSla.length === 0,
          detalhe:
            faltamSla.length === 0
              ? "Todos os tipos com prazo definido."
              : `Sem prazo em: ${faltamSla.join(", ")}.`,
        },
        {
          titulo: "Tipos de chamado em uso com SLA parametrizado",
          ok: emUsoSemSla.length === 0,
          aviso: emUsoSemSla.length > 0,
          detalhe:
            emUsoSemSla.length === 0
              ? "Todo tipo de chamado já aberto na base tem prazo cadastrado em config_sla."
              : `Existem chamados abertos em tipos sem prazo cadastrado: ${emUsoSemSla.join(", ")}. Enquanto não houver prazo, esses chamados aparecem como "SLA não parametrizado".`,
        },
        {
          titulo: "Nenhum veículo de demonstração ativo",
          ok: qtdDemo === 0,
          detalhe:
            qtdDemo === 0
              ? "A base não tem veículos marcados como teste."
              : `${qtdDemo} veículo(s) de demonstração ainda na base. Use a tela de limpeza antes de liberar.`,
        },
        {
          titulo: "Catálogo de órgãos de baixa por UF",
          ok: false,
          aviso: true,
          detalhe: "Ainda não existe cadastro de órgãos no sistema — este item depende de uma entrega futura.",
        },
        {
          titulo: "E-mail de notificação configurado",
          ok: false,
          aviso: true,
          detalhe: "As notificações hoje aparecem apenas dentro do sistema (sino). O envio por e-mail ainda não está ligado.",
        },
      ];
    },
  });

  const itens = q.data ?? [];
  const bloqueios = itens.filter((i) => !i.ok && !i.aviso).length;

  return (
    <>
      <PageHeader
        title="Prontidão para operar"
        subtitle="Confira estes pontos antes de liberar o sistema para o time"
      />

      <Card className="mb-4 p-5">
        <p className="text-lg font-bold text-foreground">Painéis operacionais</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Acesse a fila de trabalho de cada área com o seu próprio perfil de administrador.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {PAINEIS.map((p) => (
            <Button key={p.rota} asChild variant="outline" className="h-11">
              <Link to={p.rota as never}>{p.rotulo}</Link>
            </Button>
          ))}
        </div>
      </Card>



      {q.isPending ? (
        <div className="space-y-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : q.error ? (
        <Card className="p-5 text-base text-destructive">
          Não foi possível verificar a prontidão: {(q.error as Error).message}
        </Card>
      ) : (
        <div className="space-y-3">
          <Card
            className={
              bloqueios === 0
                ? "border-l-4 border-l-primary p-5"
                : "border-l-4 border-l-destructive p-5"
            }
          >
            <p className="text-lg font-bold text-foreground">
              {bloqueios === 0
                ? "Sistema pronto para operar."
                : `${bloqueios} item(ns) impedem a liberação.`}
            </p>
          </Card>

          {itens.map((item) => (
            <Card key={item.titulo} className="flex items-start gap-3 p-4">
              {item.ok ? (
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-primary" />
              ) : item.aviso ? (
                <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-secondary-foreground" />
              ) : (
                <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-destructive" />
              )}
              <div className="min-w-0">
                <p className="text-base font-semibold text-foreground">{item.titulo}</p>
                <p className="text-sm text-muted-foreground">{item.detalhe}</p>
              </div>
            </Card>
          ))}

          <Card className="p-4 text-sm text-muted-foreground">
            Atalhos:{" "}
            <Link to={"/admin/usuarios" as never} className="font-semibold text-primary underline">
              usuários
            </Link>{" "}
            ·{" "}
            <Link to={"/admin/alcadas" as never} className="font-semibold text-primary underline">
              alçadas
            </Link>{" "}
            ·{" "}
            <Link to={"/admin/sla" as never} className="font-semibold text-primary underline">
              prazos de SLA
            </Link>{" "}
            ·{" "}
            <Link to={"/admin/limpeza" as never} className="font-semibold text-primary underline">
              limpar testes
            </Link>
          </Card>
        </div>
      )}
    </>
  );
}
