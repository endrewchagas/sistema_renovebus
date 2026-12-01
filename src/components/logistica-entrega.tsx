import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { formatBRL } from "@/lib/format";

type Props = {
  veiculoId: string;
  /** Quando não informado, o cliente é resolvido pela oportunidade do veículo. */
  clienteId?: string | null;
  /** Não renderiza nada quando não houver cliente vinculado. */
  exigirCliente?: boolean;
};

const KM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const DEC = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

/**
 * Indicador informativo de logística de entrega.
 * Leitura de apoio à decisão — nunca compõe preço, margem, desconto ou custo.
 */
export function LogisticaEntrega({ veiculoId, clienteId, exigirCliente }: Props) {
  const q = useQuery({
    queryKey: ["logistica-entrega", veiculoId, clienteId ?? null],
    queryFn: async () => {
      const { data: veiculo, error: eV } = await supabase
        .from("veiculos")
        .select("id,prefixo_frota,prefixo,placa,uf,filial,unidade,empresa")
        .eq("id", veiculoId)
        .maybeSingle();
      if (eV) throw eV;

      const nomeUnidade = (veiculo as any)?.filial ?? (veiculo as any)?.unidade ?? (veiculo as any)?.empresa ?? null;
      let cidadeOrigem: string | null = null;
      if (nomeUnidade) {
        const { data: un } = await supabase
          .from("unidades_operacionais")
          .select("cidade,uf")
          .ilike("nome", nomeUnidade)
          .maybeSingle();
        cidadeOrigem = (un as any)?.cidade ?? null;
      }

      let cliente: any = null;
      let idCliente = clienteId ?? null;
      if (!idCliente) {
        const { data: ov } = await supabase
          .from("oportunidade_veiculos")
          .select("oportunidade:oportunidades(cliente_id,cliente_nome)")
          .eq("veiculo_id", veiculoId)
          .limit(1);
        idCliente = (ov?.[0] as any)?.oportunidade?.cliente_id ?? null;
      }
      if (idCliente) {
        const { data: c } = await supabase
          .from("clientes")
          .select("id,nome,uf")
          .eq("id", idCliente)
          .maybeSingle();
        cliente = c ?? null;
      }

      const { data: cfg } = await supabase
        .from("config_logistica")
        .select("preco_diesel_litro,consumo_km_litro,fator_rodoviario")
        .maybeSingle();

      const ufOrigem = (veiculo as any)?.uf ? String((veiculo as any).uf).toUpperCase() : null;
      const ufDestino = cliente?.uf ? String(cliente.uf).toUpperCase() : null;

      let capitalDestino: string | null = null;
      if (ufDestino) {
        const { data: cap } = await supabase
          .from("capitais")
          .select("cidade")
          .eq("uf", ufDestino)
          .maybeSingle();
        capitalDestino = (cap as any)?.cidade ?? null;
      }

      let km: number | null = null;
      let origemDado: string | null = null;
      if (ufOrigem && ufDestino) {
        const { data: dist } = await supabase.rpc("distancia_entrega", {
          p_uf_origem: ufOrigem,
          p_uf_destino: ufDestino,
        });
        const linha = Array.isArray(dist) ? (dist[0] as any) : (dist as any);
        km = linha?.km != null ? Number(linha.km) : null;
        origemDado = linha?.origem_dado ?? null;
      }

      return { veiculo, cidadeOrigem, cliente, cfg, ufOrigem, ufDestino, capitalDestino, km, origemDado };
    },
  });

  if (q.isLoading) return <Skeleton className="h-44 w-full" />;
  if (q.isError || !q.data) return null;

  if (exigirCliente && !q.data.cliente) return null;

  const { veiculo, cidadeOrigem, cliente, cfg, ufOrigem, ufDestino, capitalDestino, km, origemDado } = q.data;

  const preco = cfg?.preco_diesel_litro != null ? Number(cfg.preco_diesel_litro) : null;
  const consumo = cfg?.consumo_km_litro != null ? Number(cfg.consumo_km_litro) : null;
  const fator = cfg?.fator_rodoviario != null ? Number(cfg.fator_rodoviario) : null;

  const pendencias: string[] = [];
  if (!ufOrigem) pendencias.push("UF do veículo não informada — cadastre a unidade em Administração › Unidades e aplique a UF, ou edite a ficha do veículo.");
  if (!ufDestino) pendencias.push("UF do cliente não informada — preencha o estado no cadastro do cliente.");
  if (preco == null || !(preco > 0)) pendencias.push("Preço do diesel por litro não definido — Administração › Parâmetros.");
  if (consumo == null || !(consumo > 0)) pendencias.push("Consumo médio (km/l) não definido — Administração › Parâmetros.");
  if (fator == null || !(fator > 0)) pendencias.push("Fator rodoviário não definido — Administração › Parâmetros.");
  if (pendencias.length === 0 && km == null) {
    pendencias.push(
      origemDado === "sem coordenada"
        ? "Faltam coordenadas da capital de um dos estados — informe a distância em Administração › Parâmetros."
        : "Não foi possível calcular a distância entre os estados.",
    );
  }

  const custo = km != null && preco != null && consumo != null && consumo > 0 ? (km / consumo) * preco : null;

  const rotuloOrigemDado =
    origemDado === "informado" ? "informada" : origemDado === "mesma UF" ? "mesma UF" : "estimada";

  return (
    <Card className="border-dashed bg-muted/40 p-4">
      <h3 className="text-base font-bold text-foreground">Logística de entrega (informativo)</h3>

      {pendencias.length > 0 ? (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-muted-foreground">
            O indicador não pode ser calculado. Falta:
          </p>
          <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
            {pendencias.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      ) : (
        <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <Linha
            rotulo="Origem"
            valor={`${cidadeOrigem ? `${cidadeOrigem} · ` : ""}${ufOrigem}${
              (veiculo as any)?.filial ? ` (${(veiculo as any).filial})` : ""
            }`}
          />
          <Linha rotulo="Destino" valor={`${capitalDestino ?? "Capital"} · ${ufDestino}`} />
          <div>
            <dt className="text-xs font-bold uppercase text-muted-foreground">Distância</dt>
            <dd className="mt-0.5 flex items-center gap-2 text-sm tabular-nums">
              {KM.format(km as number)} km
              <Badge variant="secondary">{rotuloOrigemDado}</Badge>
            </dd>
          </div>
          <Linha rotulo="Consumo considerado" valor={`${DEC.format(consumo as number)} km/l`} />
          <Linha rotulo="Preço do diesel" valor={`${formatBRL(preco)} / litro`} />
          <Linha rotulo="Custo estimado de diesel" valor={formatBRL(custo)} destaque />
        </dl>
      )}

      <p className="mt-4 text-xs text-muted-foreground">
        Estimativa apenas para apoio à decisão. Não compõe o preço de venda nem é repassada ao cliente.
        Considera trajeto de ida, entrega na capital do estado do cliente.
        {cliente?.nome ? ` Cliente: ${cliente.nome}.` : ""}
      </p>
    </Card>
  );
}

function Linha({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <div>
      <dt className="text-xs font-bold uppercase text-muted-foreground">{rotulo}</dt>
      <dd className={`mt-0.5 text-sm tabular-nums ${destaque ? "font-bold text-foreground" : ""}`}>{valor}</dd>
    </div>
  );
}
