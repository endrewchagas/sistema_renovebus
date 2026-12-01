import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TrilhasParalelas } from "@/components/trilhas-paralelas";
import { statusVeiculoLabel } from "@/lib/veiculo-status";

/**
 * Seção com seletor de veículo que exibe o mesmo percurso de 10 etapas da
 * ficha do veículo. Usada nos painéis do Comercial, Gerente Comercial e
 * Administrador — o componente do percurso não é replicado.
 */
export function PercursoVeiculoSecao() {
  const [veiculoId, setVeiculoId] = useState("");

  const veiculos = useQuery({
    queryKey: ["percurso", "veiculos-em-processo"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("veiculos")
        .select("id,prefixo_frota,prefixo,placa,modelo,status_veiculo,updated_at")
        .not("status_veiculo", "in", "(DISPONIVEL,CANCELADO,ENTREGUE)")
        .order("updated_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
  });

  const lista = veiculos.data ?? [];
  useEffect(() => {
    if (!veiculoId && lista.length > 0) setVeiculoId(lista[0].id);
  }, [lista, veiculoId]);

  const atual = lista.find((v: any) => v.id === veiculoId);

  return (
    <section className="space-y-3">
      <Card className="p-4">
        <h2 className="text-base font-bold">Percurso das 10 etapas</h2>
        <p className="mb-3 text-sm text-muted-foreground">
          Escolha um veículo em processo para ver a situação de cada etapa e acionar o que estiver
          disponível.
        </p>
        <Label htmlFor="percurso-veiculo">Veículo</Label>
        <Select value={veiculoId} onValueChange={setVeiculoId}>
          <SelectTrigger id="percurso-veiculo" className="h-12 max-w-xl">
            <SelectValue placeholder="Selecione um veículo" />
          </SelectTrigger>
          <SelectContent>
            {lista.map((v: any) => (
              <SelectItem key={v.id} value={v.id}>
                {[v.prefixo_frota || v.prefixo || "—", v.placa, v.modelo]
                  .filter(Boolean)
                  .join(" · ")}{" "}
                — {statusVeiculoLabel(v.status_veiculo)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {lista.length === 0 && !veiculos.isLoading && (
          <p className="mt-2 text-sm text-muted-foreground">
            Nenhum veículo em processo no momento.
          </p>
        )}
      </Card>

      {atual && <TrilhasParalelas veiculoId={atual.id} statusVeiculo={atual.status_veiculo} />}
    </section>
  );
}
