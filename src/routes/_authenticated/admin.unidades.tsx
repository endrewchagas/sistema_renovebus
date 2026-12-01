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

export const Route = createFileRoute("/_authenticated/admin/unidades")({
  head: () => ({
    meta: [
      { title: "Unidades operacionais — Workflow de Vendas" },
      { name: "description", content: "Cadastro de unidades com cidade e UF, base de origem para a logística de entrega." },
      { property: "og:title", content: "Unidades operacionais" },
      { property: "og:description", content: "De-para entre a filial da planilha e a UF real do veículo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Unidades,
});

function Unidades() {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const isAdmin = profile?.perfil === "administrador";

  const [nome, setNome] = useState("");
  const [cidade, setCidade] = useState("");
  const [uf, setUf] = useState("");

  const q = useQuery({
    queryKey: ["unidades-operacionais"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("unidades_operacionais")
        .select("id,nome,cidade,uf,ativo")
        .order("nome");
      if (error) throw error;
      return data ?? [];
    },
  });

  const salvar = useMutation({
    mutationFn: async () => {
      if (nome.trim() === "") throw new Error("Informe o nome da unidade exatamente como vem na planilha.");
      if (uf.trim().length !== 2) throw new Error("Informe a UF com duas letras.");
      const { error } = await supabase.from("unidades_operacionais").upsert(
        { nome: nome.trim(), cidade: cidade.trim() || null, uf: uf.trim().toUpperCase(), ativo: true } as any,
        { onConflict: "nome" },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Unidade salva.");
      setNome(""); setCidade(""); setUf("");
      qc.invalidateQueries({ queryKey: ["unidades-operacionais"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Não foi possível salvar."),
  });

  const alternar = useMutation({
    mutationFn: async (u: any) => {
      const { error } = await supabase
        .from("unidades_operacionais")
        .update({ ativo: !u.ativo } as any)
        .eq("id", u.id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["unidades-operacionais"] }),
    onError: (e: any) => toast.error(e.message ?? "Não foi possível atualizar."),
  });

  const aplicar = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("aplicar_uf_veiculos");
      if (error) throw error;
      return Number(data ?? 0);
    },
    onSuccess: (n) => {
      toast.success(`${n} veículo(s) atualizado(s) com a UF da unidade.`);
      qc.invalidateQueries({ queryKey: ["veiculos"] });
      qc.invalidateQueries({ queryKey: ["logistica-entrega"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Não foi possível aplicar."),
  });

  return (
    <div className="space-y-4">
      <PageHeader
        back
        title="Unidades operacionais"
        subtitle="De-para entre a filial informada na planilha e a cidade/UF real do veículo"
      />

      {isAdmin && (
        <Card className="p-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_90px_auto] sm:items-end">
            <div>
              <Label htmlFor="nome">Nome da unidade (igual à planilha)</Label>
              <Input id="nome" className="h-12" value={nome} onChange={(e) => setNome(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="cidade">Cidade</Label>
              <Input id="cidade" className="h-12" value={cidade} onChange={(e) => setCidade(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="uf">UF</Label>
              <Input id="uf" className="h-12 uppercase" maxLength={2} value={uf} onChange={(e) => setUf(e.target.value)} />
            </div>
            <Button className="h-12" disabled={salvar.isPending} onClick={() => salvar.mutate()}>
              {salvar.isPending ? "Salvando…" : "Salvar unidade"}
            </Button>
          </div>
          <div className="mt-4 border-t border-border pt-3">
            <Button
              variant="outline"
              className="h-12"
              disabled={aplicar.isPending}
              onClick={() => aplicar.mutate()}
            >
              {aplicar.isPending ? "Aplicando…" : "Aplicar UF aos veículos sem UF"}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">
              Preenche a UF apenas dos veículos que estiverem sem ela, casando a filial do veículo com o
              nome da unidade. Nenhum dado existente é sobrescrito.
            </p>
          </div>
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
                  <th className="px-3 py-2">Unidade</th>
                  <th className="px-3 py-2">Cidade</th>
                  <th className="px-3 py-2">UF</th>
                  <th className="px-3 py-2">Situação</th>
                  {isAdmin && <th className="px-3 py-2" />}
                </tr>
              </thead>
              <tbody>
                {(q.data ?? []).length === 0 ? (
                  <tr>
                    <td className="px-3 py-4 text-muted-foreground" colSpan={isAdmin ? 5 : 4}>
                      Nenhuma unidade cadastrada.
                    </td>
                  </tr>
                ) : (
                  (q.data ?? []).map((u: any) => (
                    <tr key={u.id}>
                      <td className="px-3 py-2 font-medium">{u.nome}</td>
                      <td className="px-3 py-2">{u.cidade ?? "—"}</td>
                      <td className="px-3 py-2">{u.uf ?? "—"}</td>
                      <td className="px-3 py-2">{u.ativo ? "Ativa" : "Inativa"}</td>
                      {isAdmin && (
                        <td className="px-3 py-2 text-right">
                          <Button variant="outline" className="h-10" onClick={() => alternar.mutate(u)}>
                            {u.ativo ? "Inativar" : "Reativar"}
                          </Button>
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
