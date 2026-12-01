import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileDown, Play, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/use-profile";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  CASOS,
  CENARIOS,
  RESULTADO_LABEL,
  exportarRoteiroPdf,
  type CenarioId,
  type RegistroMap,
  type Resultado,
} from "@/lib/homologacao";
import { invalidarProcesso } from "@/lib/invalidar";

export const Route = createFileRoute("/_authenticated/admin/homologacao")({
  head: () => ({
    meta: [
      { title: "Homologação do processo — Workflow de Vendas" },
      {
        name: "description",
        content:
          "Gere cenários completos de teste e percorra o roteiro das travas das 10 etapas, com exportação em PDF.",
      },
      { property: "og:title", content: "Homologação do processo" },
      { property: "og:description", content: "Cenários de teste e roteiro de validação das travas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Homologacao,
});

const STORAGE_KEY = "homologacao-roteiro-v1";

interface ResultadoCenario {
  cenario: string;
  oportunidade_codigo: string | null;
  veiculos: { prefixo: string; placa: string | null; status: string }[];
  chamados: string[];
}

function Homologacao() {
  const { data: profile } = useProfile();
  const isAdmin = profile?.perfil === "administrador";

  const [registros, setRegistros] = useState<RegistroMap>({});
  const [executor, setExecutor] = useState("");
  const [gerados, setGerados] = useState<ResultadoCenario[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        setRegistros(parsed.registros ?? {});
        setExecutor(parsed.executor ?? "");
      }
    } catch {
      /* ignora leitura inválida */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ registros, executor }));
    } catch {
      /* armazenamento indisponível */
    }
  }, [registros, executor]);

  const qc = useQueryClient();

  const gerar = useMutation({
    mutationFn: async (cenario: CenarioId) => {
      const { data, error } = await supabase.rpc("gerar_cenario_homologacao", {
        p_cenario: cenario,
      });
      if (error) throw error;
      return data as unknown as ResultadoCenario;
    },
    onSuccess: (data) => {
      setGerados((g) => [data, ...g]);
      invalidarProcesso(qc);
      toast.success("Cenário gerado com veículos de demonstração.");
    },
    onError: (e: any) => toast.error(e.message ?? "Não foi possível gerar o cenário."),
  });

  function marcar(id: string, resultado: Resultado) {
    setRegistros((r) => ({
      ...r,
      [id]: { resultado: r[id]?.resultado === resultado ? "" : resultado, observacao: r[id]?.observacao ?? "" },
    }));
  }

  function observar(id: string, observacao: string) {
    setRegistros((r) => ({ ...r, [id]: { resultado: r[id]?.resultado ?? "", observacao } }));
  }

  const ok = CASOS.filter((c) => registros[c.id]?.resultado === "OK").length;
  const falhou = CASOS.filter((c) => registros[c.id]?.resultado === "FALHOU").length;
  const na = CASOS.filter((c) => registros[c.id]?.resultado === "NA").length;
  const pendente = CASOS.length - ok - falhou - na;

  if (!isAdmin) {
    return (
      <div className="space-y-4">
        <PageHeader back title="Homologação do processo" subtitle="Acesso restrito ao Administrador" />
        <Card className="p-4 text-base text-muted-foreground">
          Somente o perfil Administrador pode gerar cenários e registrar a homologação.
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-8">
      <PageHeader
        back
        title="Homologação do processo"
        subtitle="Cenários de teste e roteiro das travas das 10 etapas"
      />

      <Card className="space-y-4 p-4">
        <div>
          <h2 className="text-lg font-semibold">1. Gerar cenários de teste</h2>
          <p className="text-sm text-muted-foreground">
            Os veículos criados ficam marcados como demonstração e podem ser removidos depois sem afetar a
            frota real.
          </p>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          {CENARIOS.map((c) => (
            <div key={c.id} className="rounded-lg border p-3">
              <p className="text-base font-medium">{c.titulo}</p>
              <p className="mt-1 text-sm text-muted-foreground">{c.descricao}</p>
              <p className="mt-1 text-sm text-muted-foreground">Onde conferir: {c.onde}</p>
              <Button
                className="mt-3 h-12 w-full"
                disabled={gerar.isPending}
                onClick={() => gerar.mutate(c.id)}
              >
                <Play className="mr-2 size-4" />
                {gerar.isPending ? "Gerando…" : "Gerar cenário"}
              </Button>
            </div>
          ))}
        </div>

        {gerados.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-base font-medium">Cenários gerados nesta sessão</h3>
            {gerados.map((g, i) => (
              <div key={i} className="rounded-lg border bg-muted/40 p-3 text-sm">
                <p className="font-medium">{g.cenario}</p>
                {g.oportunidade_codigo && <p>Oportunidade: {g.oportunidade_codigo}</p>}
                {g.veiculos?.length > 0 && (
                  <p>
                    Veículos:{" "}
                    {g.veiculos
                      .map((v) => `${v.prefixo} (${v.placa ?? "sem placa"}) — ${v.status}`)
                      .join(" · ")}
                  </p>
                )}
                {g.chamados?.length > 0 && <p>Chamados: {g.chamados.join(" · ")}</p>}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="space-y-4 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">2. Roteiro de validação</h2>
            <p className="text-sm text-muted-foreground">
              Marque o resultado observado em cada caso. As travas abaixo devem ser recusadas pelo sistema.
            </p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="grid gap-1">
              <Label htmlFor="executor">Executado por</Label>
              <Input
                id="executor"
                className="h-12 w-56"
                value={executor}
                onChange={(e) => setExecutor(e.target.value)}
                placeholder="Nome de quem testou"
              />
            </div>
            <Button
              variant="outline"
              className="h-12"
              onClick={() => {
                setRegistros({});
                toast.success("Roteiro limpo.");
              }}
            >
              <RotateCcw className="mr-2 size-4" />
              Limpar
            </Button>
            <Button className="h-12" onClick={() => exportarRoteiroPdf(registros, executor)}>
              <FileDown className="mr-2 size-4" />
              Exportar PDF
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-sm">
          <Badge variant="secondary">Conformes: {ok}</Badge>
          <Badge variant="secondary">Falhas: {falhou}</Badge>
          <Badge variant="secondary">Não aplicáveis: {na}</Badge>
          <Badge variant="secondary">Pendentes: {pendente}</Badge>
        </div>

        <div className="space-y-3">
          {CASOS.map((c) => {
            const r = registros[c.id];
            return (
              <div key={c.id} className="rounded-lg border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{c.id}</Badge>
                  <span className="text-sm text-muted-foreground">{c.etapa}</span>
                  <Badge variant="secondary">{c.perfil}</Badge>
                </div>
                <p className="mt-2 text-base font-medium">{c.descricao}</p>
                <p className="mt-1 text-sm text-muted-foreground">Esperado: {c.esperado}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {(["OK", "FALHOU", "NA"] as const).map((op) => (
                    <Button
                      key={op}
                      type="button"
                      className="h-12"
                      variant={r?.resultado === op ? "default" : "outline"}
                      onClick={() => marcar(c.id, op)}
                    >
                      {RESULTADO_LABEL[op]}
                    </Button>
                  ))}
                </div>
                <Textarea
                  className="mt-3 min-h-20 text-base"
                  placeholder="Observação (mensagem exibida pelo sistema, código do chamado, etc.)"
                  value={r?.observacao ?? ""}
                  onChange={(e) => observar(c.id, e.target.value)}
                />
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
