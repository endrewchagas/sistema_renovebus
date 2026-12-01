import { createFileRoute, Link } from "@tanstack/react-router";
import { useId, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useProfile } from "@/hooks/use-profile";
import { importarVeiculos } from "@/lib/veiculos-import.functions";
import { formatBRL } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/admin/importar-veiculos")({
  head: () => ({
    meta: [
      { title: "Importar base — Workflow de Vendas" },
      { name: "description", content: "Importe a base de veículos a partir de CSV ou XLSX." },
      { property: "og:title", content: "Importar base de veículos" },
      { property: "og:description", content: "Mapeamento de colunas, pré-visualização e validação antes de gravar." },
    ],
  }),
  component: ImportarBase,
});

const CAMPOS = [
  { key: "prefixo_frota",       label: "Prefixo/Frota",        required: true,  type: "text" },
  { key: "placa",               label: "Placa",                required: true,  type: "text" },
  { key: "renavam",             label: "Renavam",              required: false, type: "text" },
  { key: "ano_fabricacao",      label: "Fab. (ano)",           required: false, type: "int" },
  { key: "ano_modelo",          label: "Ano modelo",           required: false, type: "int" },
  { key: "marca",               label: "Marca chassi",         required: false, type: "text" },
  { key: "modelo_chassi",       label: "Modelo chassi",        required: false, type: "text" },
  { key: "quilometragem",       label: "KM",                   required: false, type: "dec" },
  { key: "config_eixos",        label: "Config. eixos",        required: false, type: "text" },
  { key: "marca_carroceria",    label: "Marca carroceria",     required: false, type: "text" },
  { key: "modelo_carroceria",   label: "Modelo carroceria",    required: false, type: "text" },
  { key: "acessorios",          label: "Acessórios",           required: false, type: "text" },
  { key: "capacidade",          label: "Capacidade",           required: false, type: "int" },
  { key: "operacao",            label: "Operação",             required: false, type: "text" },
  { key: "tipo",                label: "Tipo",                 required: false, type: "text" },
  { key: "empresa",             label: "Empresa",              required: false, type: "text" },
  { key: "regional",            label: "Regional",             required: false, type: "text" },
  { key: "ata_validacao",       label: "Ata de validação",     required: false, type: "int" },
  { key: "preco_ata",           label: "Valor na ata (R$)",    required: false, type: "dec" },
  { key: "filial",              label: "Filial",               required: false, type: "text" },
  { key: "uf",                  label: "UF",                   required: false, type: "text" },
] as const;
type CampoKey = (typeof CAMPOS)[number]["key"];

const CHAVES_CAMPO = new Set<string>(CAMPOS.map((c) => c.key));

const CAMPO_TYPE: Record<CampoKey, "text" | "int" | "dec"> = Object.fromEntries(
  CAMPOS.map((c) => [c.key, c.type]),
) as any;

function parseNumero(v: unknown): number | null {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v).trim().replace(/[R$\s%]/g, "");
  const norm = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  const n = Number(norm);
  return Number.isFinite(n) ? n : null;
}

function autoMap(header: string): CampoKey | "__ignorar__" {
  const h = header.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  // Planilhas de trabalho às vezes usam o nome técnico do campo como cabeçalho.
  const tecnico = h.replace(/\s+/g, "_");
  if (CHAVES_CAMPO.has(tecnico)) return tecnico as CampoKey;
  // Colunas derivadas que juntam fabricação e modelo não alimentam campo numérico.
  if (/fab\s*[\/-]\s*mod|fabricacao\s*[\/-]\s*modelo/.test(h)) return "__ignorar__";
  if (/(prefixo|frota)/.test(h)) return "prefixo_frota";
  if (/^placa|placa/.test(h)) return "placa";
  // "MARCA CHASSI" e "MODELO CHASSI" são dados descritivos da ficha técnica.
  if (/marca.*chassi/.test(h)) return "marca";
  if (/modelo.*chassi|modelochassi/.test(h)) return "modelo_chassi";
  if (/marca.*carro/.test(h)) return "marca_carroceria";
  if (/modelo.*carro|modelocarroceria/.test(h)) return "modelo_carroceria";
  if (/^marca$/.test(h)) return "marca";
  if (/renavam/.test(h)) return "renavam";
  if (/^fab\.?$|ano.*fabric|fabricacao/.test(h)) return "ano_fabricacao";
  if (/ano.*mod|^ano mod|^ano$/.test(h)) return "ano_modelo";
  if (/^km$|quilo/.test(h)) return "quilometragem";
  if (/config.*eixo|eixo/.test(h)) return "config_eixos";
  if (/acess/.test(h)) return "acessorios";
  if (/^cap$|capacidade|lugares|pax/.test(h)) return "capacidade";
  if (/opera/.test(h)) return "operacao";
  if (/^tipo$/.test(h)) return "tipo";
  if (/empresa/.test(h)) return "empresa";
  if (/regional|regiao/.test(h)) return "regional";
  if (/ata.*valid/.test(h)) return "ata_validacao";
  if (/valor.*ata|preco.*ata|^ata$/.test(h)) return "preco_ata";
  if (/^uf$|estado/.test(h)) return "uf";
  if (/filial|unidade/.test(h)) return "filial";
  return "__ignorar__";
}

/** Fonte única das colunas do modelo: arquivo .xlsx, aba de instruções e tela. */
export const COLUNAS_MODELO = [
  "PREFIXO", "PLACA", "RENAVAM", "FAB.", "ANO MOD.", "MARCA CHASSI", "MODELO CHASSI",
  "KM", "CONFIG EIXOS", "MARCA CARROCERIA", "MODELO CARROCERIA", "ACESSORIOS", "CAP",
  "OPERACAO", "TIPO", "EMPRESA", "REGIONAL", "ATA DE VALIDACAO", "VALOR NA ATA",
];


/** Gera o modelo .xlsx com cabeçalho e aba de instruções. */
function baixarModelo() {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([COLUNAS_MODELO]), "Veículos");
  const instrucoes = [
    ["Instruções de preenchimento"],
    [""],
    ["Colunas obrigatórias", "PREFIXO e PLACA. As demais são opcionais."],
    ["Ordem das colunas", "Não importa. O sistema reconhece cada coluna pelo nome do cabeçalho."],
    ["Valores em branco", "São aceitos. O campo fica vazio na ficha do veículo."],
    ["Placa já cadastrada", "O veículo não é duplicado. Apenas os campos vazios no sistema são complementados com o que vier da planilha."],
    ["Valores em R$", "Podem vir com ou sem símbolo de moeda (ex.: 150000 ou R$ 150.000,00)."],
    [""],
    ["Colunas reconhecidas", COLUNAS_MODELO.join(", ")],
  ];
  const sh = XLSX.utils.aoa_to_sheet(instrucoes);
  sh["!cols"] = [{ wch: 24 }, { wch: 100 }];
  XLSX.utils.book_append_sheet(wb, sh, "Instruções");
  XLSX.writeFile(wb, "modelo-importacao-veiculos.xlsx");
}

function ImportarBase() {
  const uid = useId();
  const { data: profile } = useProfile();
  const importar = useServerFn(importarVeiculos);
  const qc = useQueryClient();

  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [mapping, setMapping] = useState<Record<string, CampoKey | "__ignorar__">>({});
  const [fileName, setFileName] = useState("");

  const mutation = useMutation({
    mutationFn: (payload: any) => importar({ data: payload }),
    onSuccess: (r: any) => {
      const recusadas = r.recusadas?.length ?? 0;
      toast.success(
        `${r.inseridos} veículo(s) novo(s) inserido(s) · ${r.complementados} existente(s) complementado(s) com ${r.campos_preenchidos} campo(s) · ${recusadas} linha(s) recusada(s).`,
      );
      (r.recusadas ?? []).forEach((x: any) => toast.warning(`Recusada ${x.placa}: ${x.motivo}`));
      qc.invalidateQueries({ queryKey: ["veiculos"] });
      setHeaders([]); setRows([]); setMapping({}); setFileName("");
    },
    onError: (e: any) => toast.error(e.message || "Falha na importação"),
  });

  if (profile && profile.perfil !== "administrador") {
    return (
      <div className="p-6"><Card className="p-6">Acesso restrito ao Administrador.</Card></div>
    );
  }

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFileName(f.name);
    const buf = await f.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array" });
    const sh = wb.Sheets[wb.SheetNames[0]];
    // Detecta primeira linha com cabeçalho útil (tolera linhas de título mescladas).
    const matrix = XLSX.utils.sheet_to_json<any[]>(sh, { header: 1, defval: "", raw: true, blankrows: false });
    if (matrix.length === 0) { toast.error("Arquivo vazio."); return; }
    let headerIdx = 0;
    for (let i = 0; i < Math.min(matrix.length, 10); i++) {
      const row = matrix[i].map((x) => String(x ?? "").toLowerCase());
      if (row.some((c) => /placa/.test(c)) && row.some((c) => /prefixo|frota/.test(c))) {
        headerIdx = i; break;
      }
    }
    const hdr = matrix[headerIdx].map((h, i) => String(h ?? "").trim() || `COL_${i + 1}`);
    const dataRows = matrix.slice(headerIdx + 1)
      .filter((r) => r.some((c) => c !== "" && c != null))
      .map((r) => {
        const o: Record<string, unknown> = {};
        hdr.forEach((h, i) => { o[h] = r[i]; });
        return o;
      });
    setHeaders(hdr);
    setRows(dataRows);
    const m: Record<string, CampoKey | "__ignorar__"> = {};
    hdr.forEach((h) => (m[h] = autoMap(h)));
    setMapping(m);
  }

  const { normalizadas, aceitas, rejeitadas } = useMemo(() => {
    if (rows.length === 0) return { normalizadas: [], aceitas: [], rejeitadas: [] as any[] };

    const campo2header: Partial<Record<CampoKey, string>> = {};
    Object.entries(mapping).forEach(([h, c]) => {
      if (c !== "__ignorar__" && !campo2header[c]) campo2header[c] = h;
    });

    const placasVistas = new Map<string, number>();
    const normalizadas = rows.map((row, idx) => {
      const rec: any = { __linha: idx + 2 };
      for (const campo of CAMPOS) {
        const h = campo2header[campo.key];
        let v: unknown = h ? row[h] : undefined;
        if (v === "" || v == null) v = null;
        const t = CAMPO_TYPE[campo.key];
        if (v != null && (t === "int" || t === "dec")) v = parseNumero(v);
        if (v != null && t === "int" && typeof v === "number") v = Math.trunc(v);
        if (v != null && t === "text") v = String(v).trim();
        if (v === "") v = null;
        rec[campo.key] = v;
      }
      return rec;
    });

    normalizadas.forEach((r) => {
      const p = typeof r.placa === "string" ? r.placa.toUpperCase() : null;
      if (p) placasVistas.set(p, (placasVistas.get(p) ?? 0) + 1);
    });

    const rejeitadas: any[] = [];
    const aceitas: any[] = [];
    normalizadas.forEach((r) => {
      const motivos: string[] = [];
      if (!r.prefixo_frota) motivos.push("Prefixo/frota ausente");
      if (!r.placa) motivos.push("Placa ausente");
      const p = typeof r.placa === "string" ? r.placa.toUpperCase() : null;
      if (p && (placasVistas.get(p) ?? 0) > 1) motivos.push("Placa duplicada no arquivo");
      if (motivos.length > 0) rejeitadas.push({ ...r, __motivo: motivos.join(", ") });
      else aceitas.push(r);
    });

    return { normalizadas, aceitas, rejeitadas };
  }, [rows, mapping]);

  const podeConfirmar = aceitas.length > 0 && !mutation.isPending;
  const obrigatoriosMapeados = CAMPOS.filter((c) => c.required).every((c) =>
    Object.values(mapping).includes(c.key),
  );

  const COLS_MONETARIAS: CampoKey[] = ["preco_ata"];

  return (
    <div className="p-4 sm:p-6 space-y-4">
      <PageHeader
        title="Importar base"
        subtitle="CSV ou XLSX. Mapeie as colunas, revise as linhas e confirme a importação."
      />

      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Label htmlFor={`${uid}-arquivo`} className="text-sm font-semibold text-foreground">Arquivo</Label>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Input id={`${uid}-arquivo`} type="file" accept=".csv,.xlsx,.xls" onChange={onFile} className="max-w-md" />
              {fileName && <span className="text-sm text-muted-foreground">{fileName}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-11" onClick={baixarModelo}>
              Baixar modelo de planilha
            </Button>
            <Button asChild variant="outline" className="h-11">
              <Link to="/veiculos/novo">Cadastrar veículo manualmente</Link>
            </Button>
          </div>
        </div>
        <div className="mt-4 border-t border-border pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Colunas reconhecidas
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Use estes nomes de cabeçalho na sua planilha. A ordem não importa; obrigatórios: PREFIXO e PLACA.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            REGIONAL preenche automaticamente a UF do veículo.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Valores comerciais (valor de venda, desconto, pagamento) não são importados — são definidos no próprio fluxo de venda.
          </p>
          <div className="mt-2 flex flex-wrap gap-1">
            {COLUNAS_MODELO.map((c) => (
              <span key={c} className="rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground">
                {c}
              </span>
            ))}
          </div>
        </div>
      </Card>


      {headers.length > 0 && (
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-foreground">Mapeamento de colunas</h2>
            {!obrigatoriosMapeados && (
              <Badge className="bg-status-reprovado text-status-reprovado-foreground">
                Mapeie os campos obrigatórios
              </Badge>
            )}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {headers.map((h) => (
              <div key={h} className="flex flex-col gap-1">
                <Label htmlFor={`${uid}-col-${h}`} className="truncate text-xs uppercase tracking-wide text-muted-foreground">{h}</Label>
                <Select
                  value={mapping[h] ?? "__ignorar__"}
                  onValueChange={(v) => setMapping((m) => ({ ...m, [h]: v as CampoKey | "__ignorar__" }))}
                >
                  <SelectTrigger id={`${uid}-col-${h}`} className="h-11"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__ignorar__">— Ignorar —</SelectItem>
                    {CAMPOS.map((c) => (
                      <SelectItem key={c.key} value={c.key}>
                        {c.label}{c.required ? " *" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
        </Card>
      )}

      {rows.length > 0 && (
        <Card className="p-0 overflow-hidden">
          <div className="flex items-center justify-between border-b border-border p-4">
            <h2 className="text-base font-semibold text-foreground">Pré-visualização (20 primeiras)</h2>
            <div className="flex gap-2 text-xs">
              <Badge className="bg-status-aprovado text-status-aprovado-foreground">{aceitas.length} aceitas</Badge>
              <Badge className="bg-status-reprovado text-status-reprovado-foreground">{rejeitadas.length} rejeitadas</Badge>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Linha</th>
                  {CAMPOS.map((c) => (
                    <th key={c.key} className="px-3 py-2 whitespace-nowrap">{c.label}</th>
                  ))}
                  <th className="px-3 py-2">Situação</th>
                </tr>
              </thead>
              <tbody>
                {normalizadas.slice(0, 20).map((r, i) => {
                  const rejeitada = rejeitadas.find((x) => x.__linha === r.__linha);
                  return (
                    <tr key={i} className={rejeitada ? "bg-destructive/5" : ""}>
                      <td className="px-3 py-2 tabular-nums">{r.__linha}</td>
                      {CAMPOS.map((c) => (
                        <td key={c.key} className="px-3 py-2 whitespace-nowrap">
                          {COLS_MONETARIAS.includes(c.key) && r[c.key] != null
                            ? formatBRL(r[c.key])
                            : (r[c.key] ?? "—")}
                        </td>
                      ))}
                      <td className="px-3 py-2">
                        {rejeitada ? (
                          <span className="text-xs font-medium text-destructive">{rejeitada.__motivo}</span>
                        ) : (
                          <span className="text-xs font-medium text-emerald-700">OK</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {rejeitadas.length > 0 && (
        <Card className="p-4">
          <h2 className="text-base font-semibold text-foreground">Relatório de rejeições</h2>
          <p className="mt-1 text-xs text-muted-foreground">{rejeitadas.length} linha(s) não serão importadas.</p>
          <div className="mt-3 max-h-64 overflow-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left text-xs uppercase text-muted-foreground">
                <tr><th className="px-3 py-2">Linha</th><th className="px-3 py-2">Placa</th><th className="px-3 py-2">Motivo</th></tr>
              </thead>
              <tbody>
                {rejeitadas.map((r, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 tabular-nums">{r.__linha}</td>
                    <td className="px-3 py-2">{r.placa ?? "—"}</td>
                    <td className="px-3 py-2 text-destructive">{r.__motivo}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {rows.length > 0 && (
        <div className="sticky bottom-0 flex items-center justify-between rounded-md border border-border bg-card p-4 shadow">
          <div className="text-sm text-foreground">
            <strong className="tabular-nums">{aceitas.length}</strong> linha(s) serão importadas.
            {rejeitadas.length > 0 && (
              <> <strong className="tabular-nums text-destructive">{rejeitadas.length}</strong> rejeitada(s).</>
            )}
          </div>
          <Button
            className="h-12"
            disabled={!podeConfirmar}
            onClick={() => {
              const rowsSanitized = aceitas.map(({ __linha, ...rest }: any) => rest);
              mutation.mutate({ rows: rowsSanitized });
            }}
          >
            {mutation.isPending ? "Importando..." : "Confirmar importação"}
          </Button>
        </div>
      )}
    </div>
  );
}
