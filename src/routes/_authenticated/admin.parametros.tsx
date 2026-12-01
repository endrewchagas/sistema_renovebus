import { useEffect, useState } from "react";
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

export const Route = createFileRoute("/_authenticated/admin/parametros")({
  head: () => ({
    meta: [
      { title: "Parâmetros — Workflow de Vendas" },
      { name: "description", content: "Parâmetros gerais do sistema, incluindo a logística de entrega." },
      { property: "og:title", content: "Parâmetros do sistema" },
      { property: "og:description", content: "Preço do diesel, consumo médio e fator rodoviário." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Parametros,
});

const numero = (s: string) => {
  const n = Number(String(s).replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

function Parametros() {
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const isAdmin = profile?.perfil === "administrador";

  const [diesel, setDiesel] = useState("");
  const [consumo, setConsumo] = useState("");
  const [fator, setFator] = useState("");

  const [ufO, setUfO] = useState("");
  const [ufD, setUfD] = useState("");
  const [km, setKm] = useState("");
  const [obs, setObs] = useState("");

  const cfgQ = useQuery({
    queryKey: ["config-logistica"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("config_logistica")
        .select("preco_diesel_litro,consumo_km_litro,fator_rodoviario")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const overridesQ = useQuery({
    queryKey: ["distancias-override"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("distancias_override")
        .select("uf_origem,uf_destino,km_rodoviario,observacao")
        .order("uf_origem");
      if (error) throw error;
      return data ?? [];
    },
  });

  useEffect(() => {
    if (!cfgQ.data) return;
    const c: any = cfgQ.data;
    setDiesel(c.preco_diesel_litro != null ? String(c.preco_diesel_litro).replace(".", ",") : "");
    setConsumo(c.consumo_km_litro != null ? String(c.consumo_km_litro).replace(".", ",") : "");
    setFator(c.fator_rodoviario != null ? String(c.fator_rodoviario).replace(".", ",") : "");
  }, [cfgQ.data]);

  const salvar = useMutation({
    mutationFn: async () => {
      const valores = {
        preco_diesel_litro: diesel.trim() === "" ? null : numero(diesel),
        consumo_km_litro: consumo.trim() === "" ? null : numero(consumo),
        fator_rodoviario: fator.trim() === "" ? null : numero(fator),
      };
      for (const [k, v] of Object.entries(valores)) {
        if (v !== null && !(v > 0)) throw new Error(`Informe um valor maior que zero para ${k.replaceAll("_", " ")}.`);
      }
      const { error } = await supabase.from("config_logistica").update(valores as any).eq("id", true);
      if (error) throw error;

      const anterior: any = cfgQ.data ?? {};
      const alterados = Object.entries(valores).filter(
        ([k, v]) => String(anterior[k] ?? "") !== String(v ?? ""),
      );
      for (const [k, v] of alterados) {
        await supabase.rpc("auditar", {
          _ent_tipo: "config_logistica",
          _ent_id: "00000000-0000-0000-0000-000000000000",
          _acao: "parametro_alterado",
          _campo: k,
          _antes: anterior[k] != null ? String(anterior[k]) : null,
          _depois: v != null ? String(v) : null,
        } as never);
      }
    },
    onSuccess: () => {
      toast.success("Parâmetros de logística atualizados.");
      qc.invalidateQueries({ queryKey: ["config-logistica"] });
      qc.invalidateQueries({ queryKey: ["logistica-entrega"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Não foi possível salvar."),
  });

  const salvarOverride = useMutation({
    mutationFn: async () => {
      const o = ufO.trim().toUpperCase();
      const d = ufD.trim().toUpperCase();
      const v = numero(km);
      if (o.length !== 2 || d.length !== 2) throw new Error("Informe as duas UFs com duas letras.");
      if (v == null || v < 0) throw new Error("Informe a distância em km.");
      const { error } = await supabase.from("distancias_override").upsert(
        {
          uf_origem: o,
          uf_destino: d,
          km_rodoviario: v,
          observacao: obs.trim() || null,
          atualizado_por: profile?.id ?? null,
          atualizado_em: new Date().toISOString(),
        } as any,
        { onConflict: "uf_origem,uf_destino" },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Distância informada registrada.");
      setUfO(""); setUfD(""); setKm(""); setObs("");
      qc.invalidateQueries({ queryKey: ["distancias-override"] });
      qc.invalidateQueries({ queryKey: ["logistica-entrega"] });
    },
    onError: (e: any) => toast.error(e.message ?? "Não foi possível salvar."),
  });

  const faltando = [
    diesel.trim() === "" ? "preço do diesel" : null,
    consumo.trim() === "" ? "consumo médio" : null,
    fator.trim() === "" ? "fator rodoviário" : null,
  ].filter(Boolean) as string[];

  return (
    <div className="space-y-4">
      <PageHeader back title="Parâmetros" subtitle="Configurações gerais usadas pelos indicadores do sistema" />

      <Card className="p-4">
        <h2 className="text-base font-bold text-foreground">Logística de entrega</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Usado apenas no indicador informativo de entrega. Não compõe preço de venda, margem, desconto
          nem custo de preparação.
        </p>
        {faltando.length > 0 && (
          <p className="mt-2 text-sm font-semibold text-destructive">
            Defina {faltando.join(", ")} — o indicador só aparece com os três parâmetros preenchidos.
          </p>
        )}

        {cfgQ.isLoading ? (
          <Skeleton className="mt-4 h-40 w-full" />
        ) : (
          <div className="mt-4 space-y-4">
            <Campo
              id="diesel"
              label="Preço do diesel por litro (R$)"
              ajuda="Valor de referência praticado na compra do combustível."
              value={diesel}
              onChange={setDiesel}
              disabled={!isAdmin}
            />
            <Campo
              id="consumo"
              label="Consumo médio do veículo (km por litro)"
              ajuda="Quantos quilômetros o veículo percorre com um litro de diesel."
              value={consumo}
              onChange={setConsumo}
              disabled={!isAdmin}
            />
            <Campo
              id="fator"
              label="Fator rodoviário"
              ajuda="Multiplicador aplicado sobre a distância em linha reta entre as capitais para aproximar o trajeto real por estrada. Sugestão inicial: 1,25."
              value={fator}
              onChange={setFator}
              disabled={!isAdmin}
            />
            {isAdmin ? (
              <Button className="h-12" disabled={salvar.isPending} onClick={() => salvar.mutate()}>
                {salvar.isPending ? "Salvando…" : "Salvar parâmetros"}
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">Somente o Administrador pode alterar estes parâmetros.</p>
            )}
          </div>
        )}
      </Card>

      <Card className="p-4">
        <h2 className="text-base font-bold text-foreground">Distâncias informadas</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Corrija pares de estados com a distância rodoviária real. Quando existir aqui, o indicador usa
          este valor e exibe a etiqueta “informada”.
        </p>

        {isAdmin && (
          <div className="mt-4 grid gap-3 sm:grid-cols-[80px_80px_140px_minmax(0,1fr)_auto] sm:items-end">
            <div><Label htmlFor="ufo">UF origem</Label><Input id="ufo" className="h-12 uppercase" maxLength={2} value={ufO} onChange={(e) => setUfO(e.target.value)} /></div>
            <div><Label htmlFor="ufd">UF destino</Label><Input id="ufd" className="h-12 uppercase" maxLength={2} value={ufD} onChange={(e) => setUfD(e.target.value)} /></div>
            <div><Label htmlFor="km">Km rodoviário</Label><Input id="km" className="h-12 tabular-nums" inputMode="decimal" value={km} onChange={(e) => setKm(e.target.value.replace(/[^\d.,]/g, ""))} /></div>
            <div><Label htmlFor="obs">Observação</Label><Input id="obs" className="h-12" value={obs} onChange={(e) => setObs(e.target.value)} /></div>
            <Button className="h-12" disabled={salvarOverride.isPending} onClick={() => salvarOverride.mutate()}>
              {salvarOverride.isPending ? "Salvando…" : "Registrar"}
            </Button>
          </div>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
              <tr><th className="px-3 py-2">Origem</th><th className="px-3 py-2">Destino</th><th className="px-3 py-2">Km</th><th className="px-3 py-2">Observação</th></tr>
            </thead>
            <tbody>
              {(overridesQ.data ?? []).length === 0 ? (
                <tr><td className="px-3 py-3 text-muted-foreground" colSpan={4}>Nenhuma distância informada.</td></tr>
              ) : (
                (overridesQ.data ?? []).map((d: any) => (
                  <tr key={`${d.uf_origem}-${d.uf_destino}`}>
                    <td className="px-3 py-2">{d.uf_origem}</td>
                    <td className="px-3 py-2">{d.uf_destino}</td>
                    <td className="px-3 py-2 tabular-nums">{Number(d.km_rodoviario).toLocaleString("pt-BR")}</td>
                    <td className="px-3 py-2 text-muted-foreground">{d.observacao ?? "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Campo({
  id, label, ajuda, value, onChange, disabled,
}: { id: string; label: string; ajuda: string; value: string; onChange: (v: string) => void; disabled: boolean }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_180px] sm:items-start">
      <div>
        <Label htmlFor={id}>{label}</Label>
        <p className="mt-1 text-xs text-muted-foreground">{ajuda}</p>
      </div>
      <Input
        id={id}
        className="h-12 tabular-nums"
        inputMode="decimal"
        placeholder="Não definido"
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ""))}
      />
    </div>
  );
}
