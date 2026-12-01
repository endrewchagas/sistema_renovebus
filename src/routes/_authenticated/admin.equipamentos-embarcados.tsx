import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/use-profile";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authenticated/admin/equipamentos-embarcados")({
  head: () => ({
    meta: [
      { title: "Equipamentos embarcados — Workflow de Vendas" },
      {
        name: "description",
        content:
          "Parâmetro dos tipos de equipamento embarcado usados na retirada de itens do veículo antes da entrega.",
      },
      { property: "og:title", content: "Equipamentos embarcados" },
      {
        property: "og:description",
        content: "Cadastro dos tipos de equipamento embarcado, com ordem de exibição e situação.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: EquipamentosEmbarcados,
});

type Tipo = {
  id: string;
  nome: string;
  descricao: string | null;
  ativo: boolean;
  ordem: number;
  atualizado_em: string;
};

function EquipamentosEmbarcados() {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const isAdmin = profile?.perfil === "administrador";

  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [ordem, setOrdem] = useState("0");

  const limpar = () => {
    setEditandoId(null);
    setNome("");
    setDescricao("");
    setOrdem("0");
  };

  const q = useQuery({
    queryKey: ["tipos-equipamento-embarcado"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tipos_equipamento_embarcado")
        .select("id,nome,descricao,ativo,ordem,atualizado_em")
        .order("ordem")
        .order("nome");
      if (error) throw error;
      return (data ?? []) as Tipo[];
    },
  });

  const salvar = useMutation({
    mutationFn: async () => {
      const n = nome.trim();
      if (n === "") throw new Error("Informe o nome do tipo de equipamento.");
      const o = Number.parseInt(ordem, 10);
      const registro = {
        nome: n,
        descricao: descricao.trim() || null,
        ordem: Number.isFinite(o) ? o : 0,
      };
      if (editandoId) {
        const { error } = await supabase
          .from("tipos_equipamento_embarcado")
          .update(registro as any)
          .eq("id", editandoId);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("tipos_equipamento_embarcado")
          .insert(registro as any);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editandoId ? "Tipo atualizado." : "Tipo cadastrado.");
      limpar();
      qc.invalidateQueries({ queryKey: ["tipos-equipamento-embarcado"] });
    },
    onError: (e: any) => {
      if (e?.code === "23505") {
        toast.error("Já existe um tipo de equipamento com este nome.");
        return;
      }
      toast.error(e?.message ?? "Não foi possível salvar.");
    },
  });

  const alternar = useMutation({
    mutationFn: async (t: Tipo) => {
      const { error } = await supabase
        .from("tipos_equipamento_embarcado")
        .update({ ativo: !t.ativo } as any)
        .eq("id", t.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tipos-equipamento-embarcado"] }),
    onError: (e: any) => toast.error(e?.message ?? "Não foi possível atualizar a situação."),
  });

  const editar = (t: Tipo) => {
    setEditandoId(t.id);
    setNome(t.nome);
    setDescricao(t.descricao ?? "");
    setOrdem(String(t.ordem));
  };

  return (
    <div className="space-y-4">
      <PageHeader
        back
        title="Equipamentos embarcados"
        subtitle="Tipos de equipamento embarcado considerados na retirada de itens antes da entrega"
      />

      {isAdmin && (
        <Card className="p-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_100px_auto] sm:items-end">
            <div>
              <Label htmlFor="eq-nome">Nome do tipo</Label>
              <Input id="eq-nome" className="h-12" value={nome} onChange={(e) => setNome(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="eq-descricao">Descrição (opcional)</Label>
              <Input
                id="eq-descricao"
                className="h-12"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="eq-ordem">Ordem</Label>
              <Input
                id="eq-ordem"
                className="h-12"
                inputMode="numeric"
                value={ordem}
                onChange={(e) => setOrdem(e.target.value)}
              />
            </div>
            <div className="flex gap-2">
              <Button className="h-12" disabled={salvar.isPending} onClick={() => salvar.mutate()}>
                {salvar.isPending ? "Salvando…" : editandoId ? "Salvar alterações" : "Cadastrar tipo"}
              </Button>
              {editandoId && (
                <Button variant="outline" className="h-12" onClick={limpar}>
                  Cancelar
                </Button>
              )}
            </div>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Tipos já utilizados em chamados de retirada nunca são excluídos — apenas inativados, para
            preservar o histórico.
          </p>
        </Card>
      )}

      <Card className="p-0 overflow-hidden">
        {q.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Ordem</th>
                  <th className="px-3 py-2">Tipo</th>
                  <th className="px-3 py-2">Descrição</th>
                  <th className="px-3 py-2">Situação</th>
                  {isAdmin && <th className="px-3 py-2" />}
                </tr>
              </thead>
              <tbody>
                {(q.data ?? []).length === 0 ? (
                  <tr>
                    <td className="px-3 py-4 text-muted-foreground" colSpan={isAdmin ? 5 : 4}>
                      Nenhum tipo de equipamento cadastrado.
                    </td>
                  </tr>
                ) : (
                  (q.data ?? []).map((t) => (
                    <tr key={t.id} className={t.ativo ? "" : "text-muted-foreground"}>
                      <td className="px-3 py-2">{t.ordem}</td>
                      <td className="px-3 py-2 font-medium">{t.nome}</td>
                      <td className="px-3 py-2">{t.descricao ?? "—"}</td>
                      <td className="px-3 py-2">{t.ativo ? "Ativo" : "Inativo"}</td>
                      {isAdmin && (
                        <td className="px-3 py-2">
                          <div className="flex justify-end gap-2">
                            <Button variant="outline" className="h-10" onClick={() => editar(t)}>
                              Editar
                            </Button>
                            <Button
                              variant="outline"
                              className="h-10"
                              disabled={alternar.isPending}
                              onClick={() => alternar.mutate(t)}
                            >
                              {t.ativo ? "Inativar" : "Reativar"}
                            </Button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
