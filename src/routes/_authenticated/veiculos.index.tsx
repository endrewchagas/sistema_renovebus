import { createFileRoute, Link } from "@tanstack/react-router";
import { useId, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { VeiculoStatusBadge } from "@/components/veiculo-status-badge";
import { VEICULO_STATUS_ORDER, statusVeiculoLabel } from "@/lib/veiculo-status";
import { formatBRL, formatKM } from "@/lib/format";
import { ArrowUpDown, Search, Paperclip } from "lucide-react";
import { DocumentosLoteModal } from "@/components/documentos-lote-modal";
import { useProfile } from "@/hooks/use-profile";

export const Route = createFileRoute("/_authenticated/veiculos/")({
  head: () => ({
    meta: [
      { title: "Veículos — Workflow de Vendas" },
      { name: "description", content: "Base completa de veículos com filtros, busca e ordenação." },
      { property: "og:title", content: "Veículos" },
      { property: "og:description", content: "Listagem densa de veículos com filtros e busca." },
    ],
  }),
  component: VeiculosLista,
});

type SortKey =
  | "prefixo_frota" | "placa" | "modelo" | "ano_modelo"
  | "quilometragem" | "filial" | "preco_ata" | "status_veiculo";

const PAGE_SIZE = 25;

function useDebounced<T>(v: T, ms = 300): T {
  const [d, setD] = useState(v);
  useMemo(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

function VeiculosLista() {
  const uid = useId();
  const { data: profile } = useProfile();
  const perfil = profile?.perfil;
  const [busca, setBusca] = useState("");
  const [loteOpen, setLoteOpen] = useState(false);
  const [status, setStatus] = useState<string>("__todos__");
  const [filial, setFilial] = useState<string>("__todos__");
  const [modelo, setModelo] = useState<string>("__todos__");
  const [anoDe, setAnoDe] = useState("");
  const [anoAte, setAnoAte] = useState("");
  const [precoDe, setPrecoDe] = useState("");
  const [precoAte, setPrecoAte] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("prefixo_frota");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [page, setPage] = useState(1);

  const buscaDeb = useDebounced(busca, 300);

  const facets = useQuery({
    queryKey: ["veiculos", "facets"],
    queryFn: async () => {
      const { data } = await supabase.from("veiculos").select("filial, modelo").limit(5000);
      const filiais = Array.from(new Set((data ?? []).map((r: any) => r.filial).filter(Boolean))).sort();
      const modelos = Array.from(new Set((data ?? []).map((r: any) => r.modelo).filter(Boolean))).sort();
      return { filiais, modelos };
    },
    staleTime: 5 * 60_000,
  });

  const q = useQuery({
    queryKey: [
      "veiculos", "lista",
      { buscaDeb, status, filial, modelo, anoDe, anoAte, precoDe, precoAte, sortKey, sortDir, page },
    ],
    queryFn: async () => {
      let query = supabase
        .from("veiculos_seg")
        .select(
          "id, prefixo_frota, prefixo, placa, modelo, marca, ano_fabricacao, ano_modelo, quilometragem, filial, unidade, preco_ata, status_veiculo, responsavel_id, responsavel:profiles!veiculos_responsavel_profiles_fkey(nome_completo, nome)",
          { count: "exact" },
        );
      if (status !== "__todos__") query = query.eq("status_veiculo", status as any);
      if (filial !== "__todos__") query = query.eq("filial", filial);
      if (modelo !== "__todos__") query = query.eq("modelo", modelo);
      if (anoDe) query = query.gte("ano_modelo", Number(anoDe));
      if (anoAte) query = query.lte("ano_modelo", Number(anoAte));
      if (precoDe) query = query.gte("preco_ata", Number(precoDe));
      if (precoAte) query = query.lte("preco_ata", Number(precoAte));
      if (buscaDeb.trim()) {
        const s = buscaDeb.trim();
        query = query.or(
          `placa.ilike.%${s}%,prefixo_frota.ilike.%${s}%,prefixo.ilike.%${s}%`,
        );
      }
      query = query.order(sortKey, { ascending: sortDir === "asc", nullsFirst: false });
      const from = (page - 1) * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;
      const { data, error, count } = await query.range(from, to);
      if (error) throw error;
      return { rows: data ?? [], total: count ?? 0 };
    },
    staleTime: 30_000,
  });

  function toggleSort(k: SortKey) {
    if (sortKey === k) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else { setSortKey(k); setSortDir("asc"); }
    setPage(1);
  }

  const total = q.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Veículos" subtitle="Base completa de veículos com filtros, busca e ordenação." />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-11 gap-2"
            disabled={(q.data?.rows ?? []).length === 0}
            onClick={() => setLoteOpen(true)}
          >
            <Paperclip className="h-4 w-4" />
            Anexar documentos em lote
          </Button>
        </div>
        {perfil === "administrador" && (
          <div className="flex gap-2">
            <Button asChild variant="outline" className="h-11"><Link to="/admin/importar-veiculos">Importar planilha</Link></Button>
            <Button asChild className="h-11"><Link to="/veiculos/novo">Cadastrar veículo</Link></Button>
          </div>
        )}
      </div>

      <DocumentosLoteModal
        open={loteOpen}
        onOpenChange={setLoteOpen}
        veiculos={(q.data?.rows ?? []) as any[]}
      />

      <Card className="p-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="lg:col-span-2">
            <Label htmlFor={`${uid}-busca`}>Buscar por placa ou prefixo</Label>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input id={`${uid}-busca`} className="pl-9 h-11" value={busca} onChange={(e) => { setBusca(e.target.value); setPage(1); }} placeholder="Ex.: ABC1D23" />
            </div>
          </div>
          <div>
            <Label htmlFor={`${uid}-status`}>Status</Label>
            <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
              <SelectTrigger id={`${uid}-status`} className="h-11 mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__todos__">Todos</SelectItem>
                {VEICULO_STATUS_ORDER.map((s) => (
                  <SelectItem key={s} value={s}>{statusVeiculoLabel(s)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor={`${uid}-filial`}>Filial</Label>
            <Select value={filial} onValueChange={(v) => { setFilial(v); setPage(1); }}>
              <SelectTrigger id={`${uid}-filial`} className="h-11 mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__todos__">Todas</SelectItem>
                {(facets.data?.filiais ?? []).map((f) => (
                  <SelectItem key={f} value={f}>{f}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor={`${uid}-modelo`}>Modelo</Label>
            <Select value={modelo} onValueChange={(v) => { setModelo(v); setPage(1); }}>
              <SelectTrigger id={`${uid}-modelo`} className="h-11 mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__todos__">Todos</SelectItem>
                {(facets.data?.modelos ?? []).map((m) => (
                  <SelectItem key={m} value={m}>{m}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor={`${uid}-ano-de`}>Ano (de)</Label>
            <Input id={`${uid}-ano-de`} className="h-11 mt-1" inputMode="numeric" value={anoDe} onChange={(e) => { setAnoDe(e.target.value.replace(/\D/g, "")); setPage(1); }} />
          </div>
          <div>
            <Label htmlFor={`${uid}-ano-ate`}>Ano (até)</Label>
            <Input id={`${uid}-ano-ate`} className="h-11 mt-1" inputMode="numeric" value={anoAte} onChange={(e) => { setAnoAte(e.target.value.replace(/\D/g, "")); setPage(1); }} />
          </div>
          <div>
            <Label htmlFor={`${uid}-preco-de`}>Preço ata (de)</Label>
            <Input id={`${uid}-preco-de`} className="h-11 mt-1" inputMode="decimal" value={precoDe} onChange={(e) => { setPrecoDe(e.target.value.replace(/[^\d.]/g, "")); setPage(1); }} />
          </div>
          <div>
            <Label htmlFor={`${uid}-preco-ate`}>Preço ata (até)</Label>
            <Input id={`${uid}-preco-ate`} className="h-11 mt-1" inputMode="decimal" value={precoAte} onChange={(e) => { setPrecoAte(e.target.value.replace(/[^\d.]/g, "")); setPage(1); }} />
          </div>
        </div>
      </Card>

      <Card className="p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <Th onClick={() => toggleSort("prefixo_frota")}>Prefixo</Th>
                <Th onClick={() => toggleSort("placa")}>Placa</Th>
                <Th onClick={() => toggleSort("modelo")}>Modelo</Th>
                <Th onClick={() => toggleSort("ano_modelo")}>Ano</Th>
                <Th onClick={() => toggleSort("quilometragem")}>KM</Th>
                <Th onClick={() => toggleSort("filial")}>Filial</Th>
                <Th onClick={() => toggleSort("preco_ata")}>Preço ata</Th>
                <Th onClick={() => toggleSort("status_veiculo")}>Status</Th>
                <th className="px-3 py-2">Responsável</th>
              </tr>
            </thead>
            <tbody>
              {q.isLoading && (
                <tr><td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">Carregando…</td></tr>
              )}
              {!q.isLoading && (q.data?.rows.length ?? 0) === 0 && (
                <tr><td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">Nenhum veículo encontrado.</td></tr>
              )}
              {(q.data?.rows ?? []).map((r: any) => (
                <tr key={r.id} className="border-t border-border hover:bg-muted/50">
                  <td className="px-3 py-2 font-semibold text-foreground">
                    <Link to="/veiculos/$id" params={{ id: r.id }} className="block">
                      {r.prefixo_frota ?? r.prefixo ?? "—"}
                    </Link>
                  </td>
                  <td className="px-3 py-2 tabular-nums">
                    <Link to="/veiculos/$id" params={{ id: r.id }} className="block">{r.placa ?? "—"}</Link>
                  </td>
                  <td className="px-3 py-2">{r.modelo ?? "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{r.ano_modelo ?? r.ano_fabricacao ?? "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{r.quilometragem != null ? formatKM(r.quilometragem) : "—"}</td>
                  <td className="px-3 py-2">{r.filial ?? r.unidade ?? "—"}</td>
                  <td className="px-3 py-2 tabular-nums">{r.preco_ata != null ? formatBRL(r.preco_ata) : "—"}</td>
                  <td className="px-3 py-2"><VeiculoStatusBadge status={r.status_veiculo} /></td>
                  <td className="px-3 py-2">{r.responsavel?.nome_completo ?? r.responsavel?.nome ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-border p-3 text-sm">
          <span className="text-muted-foreground tabular-nums">
            {total} veículo(s) · Página {page} de {totalPages}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" className="h-10" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Anterior</Button>
            <Button variant="outline" className="h-10" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Próxima</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

function Th({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <th className="px-3 py-2">
      <button type="button" onClick={onClick} className="inline-flex items-center gap-1 hover:text-foreground">
        {children}<ArrowUpDown className="h-3 w-3 opacity-60" />
      </button>
    </th>
  );
}
