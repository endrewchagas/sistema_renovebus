import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatBRL, formatDate } from "@/lib/format";
import { signFotos } from "@/lib/storage-fotos";
import { useProfile } from "@/hooks/use-profile";
import { gerarPdfOrcamento } from "@/lib/orcamento-pdf";
import { auditarGeracaoPdf } from "@/lib/auditar-pdf";
import { baixarPdfOrcamento } from "@/lib/orcamento-baixar-pdf";
import { cn } from "@/lib/utils";
import { invalidarProcesso } from "@/lib/invalidar";
import {
  OrcamentoVisualizadorFotos,
  type FotoView,
} from "@/components/orcamento-visualizador-fotos";

export const Route = createFileRoute("/_authenticated/orcamentos/$id")({
  head: () => ({
    meta: [
      { title: "Orçamento de preparação — Workflow de Vendas" },
      {
        name: "description",
        content: "Precificação dos serviços de preparação a partir das fotos enviadas pelo Comercial.",
      },
      { property: "og:title", content: "Orçamento de preparação" },
      {
        property: "og:description",
        content: "Serviços, classificação de custo e valores por foto do veículo.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: OrcamentoEditor,
});

type Classificacao = "CUSTO_COMERCIAL" | "CUSTO_MANUTENCAO";

interface ItemRow {
  id: string;
  novo?: boolean;
  tipo_servico: string;
  classificacao_custo: Classificacao | null;
  valor: string;
  observacao: string | null;
  anexos: string[];
}

type Foto = FotoView;

const CLASSIF: { key: Classificacao; label: string }[] = [
  { key: "CUSTO_COMERCIAL", label: "Custo comercial" },
  { key: "CUSTO_MANUTENCAO", label: "Custo manutenção" },
];

function parseValor(s: string): number {
  const n = Number(String(s).replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

const FORM_VAZIO = {
  servico: "",
  classificacao: null as Classificacao | null,
  valor: "",
  observacao: "",
};

function OrcamentoEditor() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: profile } = useProfile();
  const podeEditar = profile?.perfil === "manutencao" || profile?.perfil === "administrador";

  const orcQ = useQuery({
    queryKey: ["orcamento", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orcamentos")
        .select(
          "id,updated_at,versao,situacao_versao,status,data_orcamento,parecer_tecnico,responsavel_id,concluido_em,concluido_por,valor_total,subtotal_custo_comercial,subtotal_custo_manutencao,chamado_id,veiculo_id,veiculo:veiculos!laudos_veiculo_id_fkey(id,prefixo_frota,prefixo,placa,modelo,quilometragem,regional,uf),chamado:chamados!laudos_chamado_id_fkey(id,codigo)",
        )
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });

  const responsaveisQ = useQuery({
    queryKey: ["orcamento", "responsaveis"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,nome")
        .eq("ativo", true)
        .in("perfil", ["manutencao", "administrador"])
        .order("nome");
      if (error) throw error;
      return data ?? [];
    },
  });

  /** Serviços já usados em outros orçamentos, para sugestão por digitação. */
  const sugestoesQ = useQuery({
    queryKey: ["orcamento", "sugestoes-servico"],
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase
        .from("orcamento_itens")
        .select("tipo_servico")
        .order("created_at", { ascending: false })
        .limit(400);
      const set = new Set<string>();
      (data ?? []).forEach((r: any) => {
        const s = (r.tipo_servico ?? "").trim();
        if (s) set.add(s);
      });
      return [...set].slice(0, 100);
    },
  });

  const itensQ = useQuery({
    queryKey: ["orcamento", id, "itens"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("orcamento_itens")
        .select("id,tipo_servico,classificacao_custo,valor,observacao,created_at")
        .eq("orcamento_id", id)
        .order("created_at");
      if (error) throw error;
      const rows = (data ?? []) as any[];
      const { data: links } = await supabase
        .from("orcamento_item_anexos")
        .select("orcamento_item_id,anexo_id")
        .in(
          "orcamento_item_id",
          rows.length > 0 ? rows.map((r) => r.id) : ["00000000-0000-0000-0000-000000000000"],
        );
      return rows.map<ItemRow>((r) => ({
        id: r.id,
        tipo_servico: r.tipo_servico ?? "",
        classificacao_custo: r.classificacao_custo,
        valor: Number(r.valor ?? 0) === 0 ? "" : Number(r.valor).toLocaleString("pt-BR", {useGrouping:false,maximumFractionDigits:2}),
        observacao: r.observacao,
        anexos: (links ?? [])
          .filter((l: any) => l.orcamento_item_id === r.id)
          .map((l: any) => l.anexo_id as string),
      }));
    },
  });

  const chamadoId = orcQ.data?.chamado_id ?? null;
  const fotosQ = useQuery({
    queryKey: ["orcamento", id, "fotos", chamadoId],
    enabled: !!chamadoId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("anexos")
        .select("id,arquivo_url,legenda,data_captura,criado_em,bucket")
        .eq("entidade_tipo", "chamado")
        .eq("entidade_id", chamadoId as string)
        .eq("tipo", "FOTO")
        .order("criado_em");
      if (error) throw error;
      const rows = (data ?? []) as any[];
      const signed = await signFotos(rows.map((r) => ({ url: r.arquivo_url, bucket: r.bucket })));
      return rows.map<Foto>((r) => ({
        id: r.id,
        url: signed[r.arquivo_url] ?? r.arquivo_url,
        legenda: r.legenda,
        data_captura: r.data_captura ?? r.criado_em,
      }));
    },
  });

  const [itens, setItens] = useState<ItemRow[]>([]);
  const [cab, setCab] = useState({ data_orcamento: "", parecer: "", responsavel_id: "" });
  const [salvando, setSalvando] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [concluindo, setConcluindo] = useState(false);
  const [ampliada, setAmpliada] = useState<Foto | null>(null);
  const carregado = useRef(false);

  // Estado do fluxo por foto
  const [indice, setIndice] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rotacao, setRotacao] = useState(0);
  const [form, setForm] = useState(FORM_VAZIO);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [mostrarObs, setMostrarObs] = useState(false);
  const [outrasFotos, setOutrasFotos] = useState<string[]>([]);
  const [mostrarOutras, setMostrarOutras] = useState(false);
  const [semReparo, setSemReparo] = useState<string[]>([]);
  const [avancarApos, setAvancarApos] = useState(false);
  const [avisoConclusao, setAvisoConclusao] = useState(false);
  const [dadosAbertos, setDadosAbertos] = useState(false);
  const paginaRef = useRef<HTMLDivElement>(null);
  const barraRef = useRef<HTMLDivElement>(null);

  // A barra fixa de ações informa sua altura real à página, para que a coluna
  // sticky e o espaçamento inferior acompanhem quebras de linha.
  useEffect(() => {
    const barra = barraRef.current;
    const pagina = paginaRef.current;
    if (!barra || !pagina || typeof ResizeObserver === "undefined") return;
    const aplicar = () =>
      pagina.style.setProperty("--barra-acoes", `${Math.ceil(barra.offsetHeight)}px`);
    aplicar();
    const ro = new ResizeObserver(aplicar);
    ro.observe(barra);
    return () => ro.disconnect();
  });

  // Só chama atenção enquanto o responsável técnico é pendência.
  useEffect(() => {
    if (orcQ.data) setDadosAbertos(!orcQ.data.responsavel_id);
  }, [orcQ.data]);



  const chaveSessao = `orcamento:${id}`;
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const bruto = window.sessionStorage.getItem(chaveSessao);
      if (bruto) {
        const s = JSON.parse(bruto);
        if (Array.isArray(s.semReparo)) setSemReparo(s.semReparo);
        if (typeof s.avancarApos === "boolean") setAvancarApos(s.avancarApos);
      }
    } catch {
      /* sessão sem estado prévio */
    }
  }, [chaveSessao]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.sessionStorage.setItem(chaveSessao, JSON.stringify({ semReparo, avancarApos }));
  }, [chaveSessao, semReparo, avancarApos]);

  useEffect(() => {
    if (itensQ.data && !carregado.current) {
      setItens(itensQ.data);
      carregado.current = true;
    }
  }, [itensQ.data]);

  useEffect(() => {
    if (orcQ.data) {
      setCab({
        data_orcamento: orcQ.data.data_orcamento ?? new Date().toISOString().slice(0, 10),
        parecer: orcQ.data.parecer_tecnico ?? "",
        responsavel_id: orcQ.data.responsavel_id ?? "",
      });
    }
  }, [orcQ.data]);

  const subComercial = useMemo(
    () =>
      itens
        .filter((i) => i.classificacao_custo === "CUSTO_COMERCIAL")
        .reduce((s, i) => s + parseValor(i.valor), 0),
    [itens],
  );
  const subManutencao = useMemo(
    () =>
      itens
        .filter((i) => i.classificacao_custo === "CUSTO_MANUTENCAO")
        .reduce((s, i) => s + parseValor(i.valor), 0),
    [itens],
  );
  const total = subComercial + subManutencao;

  const completo =
    itens.length > 0 &&
    itens.every(
      (i) => i.tipo_servico.trim().length > 0 && !!i.classificacao_custo && parseValor(i.valor) > 0,
    );

  function patch(itemId: string, p: Partial<ItemRow>) {
    setItens((prev) => prev.map((i) => (i.id === itemId ? { ...i, ...p } : i)));
  }

  async function salvar(silencioso = false): Promise<boolean> {
    if (!podeEditar) return false;
    setSalvando(true);
    try {
      let lista = [...itens];
      const temFormulario = form.servico.trim() || form.valor || form.classificacao || form.observacao.trim();
      if (temFormulario) {
        if (!fotoAtual || !form.servico.trim() || !form.classificacao || parseValor(form.valor) <= 0) {
          throw new Error("Complete o serviço, a classificação e o valor do lançamento antes de salvar.");
        }
        const item: ItemRow = {
          id: editandoId || crypto.randomUUID(), novo: !editandoId,
          tipo_servico: form.servico.trim(), classificacao_custo: form.classificacao,
          valor: form.valor, observacao: form.observacao.trim() || null,
          anexos: [fotoAtual.id, ...outrasFotos.filter(a => a !== fotoAtual.id)],
        };
        lista = editandoId ? lista.map(i => i.id === editandoId ? item : i) : [...lista, item];
      }
      const normalizados = lista.map(i => ({...i, id:i.id.replace(/^novo-/, ''), valor:parseValor(i.valor)}));
      const {data, error} = await (supabase as any).rpc('salvar_rascunho_orcamento', {
        id, updated_at:orcQ.data?.updated_at, cab, itens:normalizados,
      });
      if (error) throw new Error(error.message);
      const atualizados = normalizados.map(i => ({...i,novo:false,valor:i.valor.toLocaleString('pt-BR',{useGrouping:false,maximumFractionDigits:2})}));
      setItens(atualizados);
      qc.setQueryData(['orcamento',id,'itens'],atualizados);
      qc.setQueryData(['orcamento',id],(prev:any)=>({
        ...prev, updated_at:data.updated_at,
        data_orcamento:cab.data_orcamento || null,
        parecer_tecnico:cab.parecer || null,
        responsavel_id:cab.responsavel_id || null,
      }));
      limparForm();
      carregado.current = true;
      if (!silencioso) toast.success("Orçamento salvo.");
      return true;
    } catch (e: any) {
      toast.error(e?.message ?? "Falha ao salvar o orçamento.");
      return false;
    } finally {
      setSalvando(false);
    }
  }

  async function devolver() {
    if (!completo) return;
    if (!cab.responsavel_id) {
      toast.error("Informe o responsável técnico pela precificação antes de concluir o orçamento.");
      return;
    }
    setConcluindo(true);
    const ok = await salvar(true);
    if (!ok) return setConcluindo(false);
    const revisao = orcQ.data?.situacao_versao === "EM_REVISAO";
    const { error } = revisao
      ? await supabase.rpc("concluir_revisao_orcamento" as any, {
          p_chamado: orcQ.data?.chamado_id,
          p_comentario: cab.parecer || null,
        })
      : await supabase.rpc("concluir_orcamento" as any, { p_orcamento: id });
    setConcluindo(false);
    if (error) return toast.error(error.message);
    toast.success(
      revisao
        ? `Revisão concluída. Novo custo de preparação: ${formatBRL(total)}. O preço volta à alçada.`
        : `Orçamento de ${formatBRL(total)} devolvido ao Comercial.`,
    );
    invalidarProcesso(qc);
    qc.invalidateQueries({ queryKey: ["orcamento", id] });
    navigate({ to: "/minha-fila/manutencao" as never });
  }


  async function exportarPdf() {
    const o = orcQ.data;
    if (!o) return;
    setExportando(true);
    try {
      // Somente leitura: nada pendente no formulário, então o PDF sai direto do banco.
      if (o.status === "CONCLUIDO" || !podeEditar) {
        await baixarPdfOrcamento(id);
        return;
      }
      const ve = o.veiculo ?? {};
      const listaFotos = fotosQ.data ?? [];
      const { data: vinculo } = await supabase
        .from("oportunidade_veiculos")
        .select("oportunidade:oportunidades(codigo,cliente_nome)")
        .eq("veiculo_id", o.veiculo_id as string)
        .limit(1)
        .maybeSingle();
      const op = (vinculo as any)?.oportunidade ?? null;
      const blob = await gerarPdfOrcamento({
        numero: o.chamado?.codigo ?? null,
        prefixo: ve.prefixo_frota || ve.prefixo || null,
        data_orcamento: cab.data_orcamento || null,
        modelo_chassi: ve.modelo || null,
        placa: ve.placa ?? null,
        quilometragem: ve.quilometragem != null ? String(ve.quilometragem) : null,
        regional: ve.regional ?? null,
        uf: ve.uf ?? null,
        cliente_nome: op?.cliente_nome ?? null,
        oportunidade_codigo: op?.codigo ?? null,
        responsavel:
          (responsaveisQ.data ?? []).find((r: any) => r.id === cab.responsavel_id)?.nome ?? null,
        precificado_em: (o.concluido_em ?? cab.data_orcamento ?? "").slice(0, 10) || null,
        parecer: cab.parecer || null,
        itens: itens.map((i) => ({
          tipo_servico: i.tipo_servico,
          classificacao_custo: i.classificacao_custo ?? "CUSTO_MANUTENCAO",
          valor: parseValor(i.valor),
          observacao: i.observacao,
          fotos: i.anexos
            .map((a) => listaFotos.find((f) => f.id === a))
            .filter(Boolean)
            .map((f) => ({ url: (f as Foto).url, legenda: (f as Foto).legenda })),
        })),
      });
      await auditarGeracaoPdf("orcamento", o.chamado_id ?? id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `orcamento-${o.chamado?.codigo ?? id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      toast.error(e?.message ?? "Falha ao gerar o PDF.");
    } finally {
      setExportando(false);
    }
  }

  const fotos = fotosQ.data ?? [];
  const fotoAtual = fotos[indice] ?? null;

  const resumoFoto = useCallback(
    (fotoId: string) => {
      const doFoto = itens.filter((i) => i.anexos.includes(fotoId));
      return {
        qtd: doFoto.length,
        total: doFoto.reduce((s, i) => s + parseValor(i.valor), 0),
        semReparo: semReparo.includes(fotoId),
      };
    },
    [itens, semReparo],
  );

  const avaliadas = fotos.filter(
    (f) => itens.some((i) => i.anexos.includes(f.id)) || semReparo.includes(f.id),
  );
  const naoAvaliadas = fotos.filter((f) => !avaliadas.includes(f));

  const irPara = useCallback((i: number) => {
    setIndice(i);
    setZoom(1);
    setRotacao(0);
  }, []);

  /** Vai para a próxima foto ainda não avaliada; avisa quando não houver. */
  const irParaProximaPendente = useCallback(
    (idsAvaliados: string[]) => {
      const pendente = (di: number) => {
        for (let k = 1; k <= fotos.length; k++) {
          const j = (di + k) % fotos.length;
          const f = fotos[j];
          if (f && !idsAvaliados.includes(f.id)) return j;
        }
        return -1;
      };
      const alvo = pendente(indice);
      if (alvo === -1) {
        toast.info("Todas as fotos foram avaliadas");
        return;
      }
      irPara(alvo);
    },
    [fotos, indice, irPara],
  );

  function limparForm() {
    setForm(FORM_VAZIO);
    setEditandoId(null);
    setMostrarObs(false);
    setOutrasFotos([]);
    setMostrarOutras(false);
  }

  function lancarServico() {
    if (!fotoAtual) return;
    if (!form.servico.trim()) return toast.error("Informe o serviço.");
    if (!form.classificacao) return toast.error("Escolha a classificação do custo.");
    if (parseValor(form.valor) <= 0) return toast.error("Informe um valor maior que zero.");

    const anexos = [fotoAtual.id, ...outrasFotos.filter((a) => a !== fotoAtual.id)];
    if (editandoId) {
      const alvo = itens.find((i) => i.id === editandoId);
      const extras = (alvo?.anexos ?? []).filter(
        (a) => a !== fotoAtual.id && !outrasFotos.includes(a),
      );
      patch(editandoId, {
        tipo_servico: form.servico.trim(),
        classificacao_custo: form.classificacao,
        valor: form.valor,
        observacao: form.observacao.trim() || null,
        anexos: mostrarOutras ? anexos : [...anexos, ...extras],
      });
      toast.success("Serviço atualizado.");
    } else {
      setItens((prev) => [
        ...prev,
        {
          id: `novo-${crypto.randomUUID()}`,
          novo: true,
          tipo_servico: form.servico.trim(),
          classificacao_custo: form.classificacao,
          valor: form.valor,
          observacao: form.observacao.trim() || null,
          anexos,
        },
      ]);
      toast.success("Serviço lançado nesta foto.");
    }
    setSemReparo((prev) => prev.filter((x) => x !== fotoAtual.id));
    limparForm();
    if (!editandoId && avancarApos) {
      irParaProximaPendente([...avaliadas.map((f) => f.id), fotoAtual.id, ...anexos]);
    }
  }

  function editarItem(item: ItemRow) {
    setEditandoId(item.id);
    setForm({
      servico: item.tipo_servico,
      classificacao: item.classificacao_custo,
      valor: item.valor,
      observacao: item.observacao ?? "",
    });
    setMostrarObs(!!item.observacao);
    setOutrasFotos(item.anexos.filter((a) => a !== fotoAtual?.id));
    setMostrarOutras(item.anexos.length > 1);
  }

  function marcarSemReparo() {
    if (!fotoAtual) return;
    const marcada = semReparo.includes(fotoAtual.id);
    setSemReparo((prev) =>
      marcada ? prev.filter((x) => x !== fotoAtual.id) : [...prev, fotoAtual.id],
    );
    if (!marcada) irParaProximaPendente([...avaliadas.map((f) => f.id), fotoAtual.id]);
  }

  /** Atalhos de teclado, ignorados quando o foco está num campo de texto. */
  function onAtalho(e: KeyboardEvent) {
    const alvo = e.target as HTMLElement | null;
    if (
      alvo &&
      (["INPUT", "TEXTAREA", "SELECT"].includes(alvo.tagName) || alvo.isContentEditable)
    )
      return;
    if (fotos.length === 0) return;
    if (e.key === "ArrowLeft") return irPara(Math.max(0, indice - 1));
    if (e.key === "ArrowRight") return irPara(Math.min(fotos.length - 1, indice + 1));
    if (e.key === "n" || e.key === "N") {
      if (podeEditar && orcQ.data?.status !== "CONCLUIDO") marcarSemReparo();
      return;
    }
    if (e.key === "+" || e.key === "=") return setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))));
    if (e.key === "-") return setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))));
    if (e.key === "r" || e.key === "R") return setRotacao((r) => (r + 90) % 360);
  }
  const atalhoRef = useRef(onAtalho);
  atalhoRef.current = onAtalho;
  useEffect(() => {
    const h = (e: KeyboardEvent) => atalhoRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);




  if (orcQ.isLoading || itensQ.isLoading) {
    return (
      <div className="space-y-4">
        <PageHeader title="Orçamento" back />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  const o = orcQ.data;
  if (!o) return <PageHeader title="Orçamento não encontrado" back />;
  const v = o.veiculo ?? {};
  const concluido = o.status === "CONCLUIDO";
  const superada = o.situacao_versao === "SUPERADA";
  const readOnly = concluido || superada || !podeEditar;
  const itensDaFoto = fotoAtual ? itens.filter((i) => i.anexos.includes(fotoAtual.id)) : [];

  return (
    <div
      ref={paginaRef}
      className="space-y-5 pb-[var(--barra-acoes)]"
      style={{ ["--barra-acoes" as string]: "180px" }}
    >
      <PageHeader
        title={`Orçamento · v${o.versao ?? 1}${superada ? " (superada)" : ""}`}
        subtitle={
          superada
            ? "Versão superada — somente leitura. A versão vigente é a que vale."
            : o.chamado?.codigo
              ? `Chamado ${o.chamado.codigo}`
              : undefined
        }
        back
        fallbackTo="/minha-fila/manutencao"
        actions={
          <Button variant="outline" className="h-12" disabled={exportando} onClick={exportarPdf}>
            {exportando ? "Gerando…" : "Exportar PDF"}
          </Button>
        }
      />

      {/* Identificação do veículo — faixa compacta */}
      <Collapsible open={dadosAbertos} onOpenChange={setDadosAbertos}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border px-4 py-2">
          <p className="min-w-0 truncate text-sm font-semibold">
            {[
              v.prefixo_frota || v.prefixo,
              v.placa,
              v.modelo,
              v.quilometragem != null
                ? `${Number(v.quilometragem).toLocaleString("pt-BR")} km`
                : null,
            ]
              .filter(Boolean)
              .join(" · ") || "Veículo sem identificação"}
          </p>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="h-10 shrink-0 text-sm">
              {dadosAbertos ? "Ocultar dados do orçamento" : "Ver dados do orçamento"}
            </Button>
          </CollapsibleTrigger>
        </div>
        <CollapsibleContent>
          <Card className="mt-2 grid gap-4 p-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="data">Data do orçamento</Label>
              <Input
                id="data"
                type="date"
                className="h-12"
                value={cab.data_orcamento}
                disabled={readOnly}
                onChange={(e) => setCab((c) => ({ ...c, data_orcamento: e.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="resp">
                Responsável técnico pela precificação <span className="text-destructive">*</span>
              </Label>
              <Select
                value={cab.responsavel_id}
                disabled={readOnly}
                onValueChange={(val) => setCab((c) => ({ ...c, responsavel_id: val }))}
              >
                <SelectTrigger id="resp" className="h-12">
                  <SelectValue placeholder="Selecione o responsável técnico" />
                </SelectTrigger>
                <SelectContent>
                  {(responsaveisQ.data ?? []).map((r: any) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.nome ?? "Sem nome"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="mt-1 text-xs text-muted-foreground">
                {orcQ.data?.concluido_em
                  ? `Precificado por ${(responsaveisQ.data ?? []).find((r: any) => r.id === cab.responsavel_id)?.nome ?? "—"} em ${formatDate(orcQ.data.concluido_em)}`
                  : "Obrigatório para concluir o orçamento."}
              </p>
            </div>
          </Card>
        </CollapsibleContent>
      </Collapsible>

      {/* Fluxo por foto */}
      <div className="grid gap-4 lg:grid-cols-[55fr_45fr] lg:items-start">
        <div className="sticky top-2 z-10 h-[45vh] lg:top-4 lg:h-[calc(100dvh-2rem-var(--barra-acoes))]">
          <Card className="flex h-full flex-col gap-2 p-3">
            <OrcamentoVisualizadorFotos
              fotos={fotos}
              indice={Math.min(indice, Math.max(0, fotos.length - 1))}
              onIndice={irPara}
              resumo={resumoFoto}
              zoom={zoom}
              rotacao={rotacao}
              onZoom={setZoom}
              onRotacao={setRotacao}
              onAmpliar={() => fotoAtual && setAmpliada(fotoAtual)}
            />
            <p className="shrink-0 text-xs text-muted-foreground">
              Setas para navegar · N para sem reparo · + e - para zoom
            </p>
          </Card>
        </div>


        <div className="space-y-4">
          <Card className="space-y-4 p-4">
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold">
                {fotoAtual?.legenda ?? (fotoAtual ? `Foto ${indice + 1}` : "Sem fotos")}
              </h2>
              <p className="text-xs text-muted-foreground">
                {itensDaFoto.length} serviço(s) lançado(s) nesta foto
                {fotoAtual && semReparo.includes(fotoAtual.id) ? " · marcada como sem reparo" : ""}
              </p>
            </div>

            {!readOnly && fotoAtual && (
              <div className="space-y-3">
                <h3 className="text-sm font-bold">
                  {editandoId ? "Editar serviço" : "Lançamento rápido"}
                </h3>
                <div>
                  <Label htmlFor="servico">Serviço</Label>
                  <Input
                    id="servico"
                    list="sugestoes-servico"
                    className="h-12"
                    maxLength={200}
                    placeholder="Ex.: polimento e retoque de pintura"
                    value={form.servico}
                    onChange={(e) => setForm((f) => ({ ...f, servico: e.target.value }))}
                  />
                  <datalist id="sugestoes-servico">
                    {(sugestoesQ.data ?? []).map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {CLASSIF.map((c) => (
                    <Button
                      key={c.key}
                      variant={form.classificacao === c.key ? "default" : "outline"}
                      className="h-12 text-xs sm:text-sm"
                      onClick={() => setForm((f) => ({ ...f, classificacao: c.key }))}
                    >
                      {c.label}
                    </Button>
                  ))}
                </div>

                <div>
                  <Label htmlFor="valor">Valor (R$)</Label>
                  <Input
                    id="valor"
                    className="h-12 text-right tabular-nums"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={form.valor}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, valor: e.target.value.replace(/[^\d.,]/g, "") }))
                    }
                  />
                </div>

                {mostrarObs ? (
                  <div>
                    <Label htmlFor="obs">Observação (opcional)</Label>
                    <Textarea
                      id="obs"
                      rows={2}
                      maxLength={500}
                      value={form.observacao}
                      onChange={(e) => setForm((f) => ({ ...f, observacao: e.target.value }))}
                    />
                  </div>
                ) : (
                  <Button variant="ghost" className="h-10 px-0" onClick={() => setMostrarObs(true)}>
                    + Observação
                  </Button>
                )}

                <div className="space-y-2">
                  <Button
                    variant="ghost"
                    className="h-10 px-0"
                    onClick={() => setMostrarOutras((m) => !m)}
                  >
                    {mostrarOutras ? "Ocultar outras fotos" : "Aplicar também a outras fotos"}
                    {outrasFotos.length > 0 ? ` (${outrasFotos.length})` : ""}
                  </Button>
                  {mostrarOutras && (
                    <ul className="flex gap-2 overflow-x-auto pb-1">
                      {fotos
                        .filter((f) => f.id !== fotoAtual.id)
                        .map((f) => {
                          const sel = outrasFotos.includes(f.id);
                          return (
                            <li key={f.id} className="shrink-0">
                              <button
                                type="button"
                                aria-pressed={sel}
                                aria-label={`Aplicar também à foto ${f.legenda ?? ""}`}
                                onClick={() =>
                                  setOutrasFotos((prev) =>
                                    sel ? prev.filter((x) => x !== f.id) : [...prev, f.id],
                                  )
                                }
                                className={cn(
                                  "block overflow-hidden rounded border-2",
                                  sel ? "border-primary" : "border-border opacity-60",
                                )}
                              >
                                <img src={f.url} alt="" className="h-[54px] w-[72px] object-cover" loading="lazy" />
                              </button>
                            </li>
                          );
                        })}
                    </ul>
                  )}
                </div>

                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={avancarApos}
                    onCheckedChange={(c) => setAvancarApos(c === true)}
                    aria-label="Avançar após lançar"
                  />
                  Avançar para a próxima foto após lançar
                </label>

                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button className="h-12 flex-1" onClick={lancarServico}>
                    {editandoId ? "Salvar alteração" : "Lançar serviço"}
                  </Button>
                  {editandoId && (
                    <Button variant="outline" className="h-12" onClick={limparForm}>
                      Cancelar
                    </Button>
                  )}
                </div>

                <Button variant="secondary" className="h-12 w-full" onClick={marcarSemReparo}>
                  {semReparo.includes(fotoAtual.id)
                    ? "Desmarcar “sem reparo necessário”"
                    : "Marcar foto como sem reparo necessário"}
                </Button>
              </div>
            )}

            {itensDaFoto.length === 0 ? (
              <p className="border-t border-border pt-4 text-sm text-muted-foreground">
                Nenhum serviço lançado nesta foto ainda.
              </p>
            ) : (
              <ul className="max-h-[30vh] space-y-2 overflow-y-auto border-t border-border pt-4">
                {itensDaFoto.map((i) => (
                  <li
                    key={i.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-border p-3"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold">{i.tipo_servico || "Sem descrição"}</div>
                      <div className="text-xs text-muted-foreground">
                        {CLASSIF.find((c) => c.key === i.classificacao_custo)?.label ?? "Sem classificação"}
                        {i.anexos.length > 1 ? ` · ${i.anexos.length} fotos` : ""}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className="text-sm font-bold tabular-nums">{formatBRL(parseValor(i.valor))}</span>
                      {!readOnly && (
                        <>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-10 w-10"
                            aria-label="Editar serviço"
                            onClick={() => editarItem(i)}
                          >
                            <Pencil className="h-4 w-4" aria-hidden />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-10 w-10 text-destructive"
                            aria-label="Excluir serviço"
                            onClick={() => {
                              setItens((prev) => prev.filter((x) => x.id !== i.id));
                              if (editandoId === i.id) limparForm();
                            }}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden />
                          </Button>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="p-4">
            <Label htmlFor="parecer">Parecer técnico (opcional)</Label>
            <Textarea
              id="parecer"
              rows={3}
              maxLength={2000}
              placeholder="Considerações sobre o estado do veículo e os serviços orçados."
              value={cab.parecer}
              disabled={readOnly}
              onChange={(e) => setCab((c) => ({ ...c, parecer: e.target.value }))}
            />
          </Card>
        </div>
      </div>

      {/* Totais + ações fixos */}
      <div
        ref={barraRef}
        className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 p-3 backdrop-blur lg:pl-64"
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-2 md:flex-row md:items-center md:gap-4">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm md:flex-1">
            <TotalInline label="Comercial" valor={formatBRL(subComercial)} />
            <span className="text-muted-foreground">·</span>
            <TotalInline label="Manutenção" valor={formatBRL(subManutencao)} />
            <span className="text-muted-foreground">·</span>
            <TotalInline label="Total" valor={formatBRL(total)} forte />
          </div>

          {fotos.length > 0 && (
            <div className="min-w-0 md:w-56">
              <p className="text-xs text-muted-foreground">
                {avaliadas.length} de {fotos.length} fotos avaliadas
              </p>
              <Progress
                className="h-1.5"
                value={fotos.length > 0 ? (avaliadas.length / fotos.length) * 100 : 0}
              />
            </div>
          )}

          {!readOnly && (
            <div className="flex flex-col gap-2 sm:flex-row md:shrink-0">
              <Button
                variant="outline"
                className="h-11 flex-1"
                disabled={salvando || concluindo}
                onClick={() => salvar()}
              >
                {salvando ? "Salvando…" : "Salvar rascunho"}
              </Button>
              <Button
                className="h-11 flex-1"
                disabled={!completo || salvando || concluindo}
                onClick={() => (naoAvaliadas.length > 0 ? setAvisoConclusao(true) : devolver())}
              >
                {concluindo ? "Enviando…" : "Concluir e devolver ao Comercial"}
              </Button>
            </div>
          )}
          {!readOnly && !completo && (
            <p className="text-xs text-muted-foreground md:hidden">
              Cada item precisa de tipo de serviço, classificação de custo e valor maior que zero.
            </p>
          )}
          {concluido && (
            <p className="text-xs font-semibold text-muted-foreground">
              Orçamento concluído e devolvido ao Comercial.
            </p>
          )}
        </div>
      </div>


      <Dialog open={avisoConclusao} onOpenChange={setAvisoConclusao}>
        <DialogContent className="max-w-md">
          <DialogTitle className="text-base">Fotos ainda não avaliadas</DialogTitle>
          <DialogDescription>
            Você pode voltar e avaliar as fotos pendentes ou concluir o orçamento assim mesmo,
            devolvendo-o ao Comercial sem parecer para essas fotos.
          </DialogDescription>
          <p className="text-sm text-muted-foreground">
            {naoAvaliadas.length} foto(s) sem serviço lançado e sem marcação de “sem reparo”:
          </p>
          <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
            {naoAvaliadas.map((f) => (
              <li key={f.id} className="truncate">
                • Foto {fotos.indexOf(f) + 1} — {f.legenda ?? "sem legenda"}
              </li>
            ))}
          </ul>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="outline"
              className="h-12 flex-1"
              onClick={() => {
                const alvo = naoAvaliadas[0];
                if (alvo) irPara(fotos.indexOf(alvo));
                setAvisoConclusao(false);
              }}
            >
              Revisar fotos
            </Button>
            <Button
              className="h-12 flex-1"
              disabled={concluindo}
              onClick={() => {
                setAvisoConclusao(false);
                devolver();
              }}
            >
              Concluir mesmo assim
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!ampliada} onOpenChange={(open) => !open && setAmpliada(null)}>
        <DialogContent className="max-w-3xl">
          <DialogTitle className="text-base">{ampliada?.legenda ?? "Foto do veículo"}</DialogTitle>
          <DialogDescription>
            Visualização ampliada da foto enviada pelo Comercial, com a data em que foi capturada.
          </DialogDescription>
          {ampliada && (
            <>
              <img
                src={ampliada.url}
                alt={ampliada.legenda ?? "Foto do veículo ampliada"}
                className="max-h-[70vh] w-full rounded object-contain"
              />
              <p className="text-xs text-muted-foreground">
                Captura: {formatDate(ampliada.data_captura)}
              </p>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TotalInline({ label, valor, forte }: { label: string; valor: string; forte?: boolean }) {
  return (
    <span className={cn("tabular-nums", forte && "font-bold")}>
      <span className="text-muted-foreground">{label} </span>
      {valor}
    </span>
  );
}

