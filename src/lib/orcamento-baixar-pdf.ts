import { supabase } from "@/integrations/supabase/client";
import { signFotos } from "@/lib/storage-fotos";
import { gerarPdfOrcamento, type OrcamentoPdfItem } from "@/lib/orcamento-pdf";
import { auditarGeracaoPdf } from "@/lib/auditar-pdf";

/**
 * Monta o PDF de um orçamento a partir do banco (orçamento, chamado, veículo,
 * itens e fotos) e dispara o download. Serve tanto à tela do orçamento quanto
 * à tela do chamado, sem depender do estado do formulário.
 */
export async function baixarPdfOrcamento(orcamentoId: string): Promise<void> {
  const { data: orc, error } = await supabase
    .from("orcamentos")
    .select(
      "id,data_orcamento,parecer_tecnico,responsavel_id,concluido_em,chamado_id,veiculo_id,veiculo:veiculos!laudos_veiculo_id_fkey(prefixo_frota,prefixo,placa,modelo,quilometragem,regional,uf),chamado:chamados!laudos_chamado_id_fkey(codigo)",
    )
    .eq("id", orcamentoId)
    .maybeSingle();
  if (error) throw error;
  if (!orc) throw new Error("Orçamento não encontrado.");

  const o = orc as any;
  const ve = o.veiculo ?? {};

  const [{ data: itensRaw }, { data: perfil }, { data: vinculo }] = await Promise.all([
    supabase
      .from("orcamento_itens")
      .select("id,tipo_servico,classificacao_custo,valor,observacao,created_at")
      .eq("orcamento_id", orcamentoId)
      .order("created_at"),
    o.responsavel_id
      ? supabase.from("profiles").select("nome,nome_completo").eq("id", o.responsavel_id).maybeSingle()
      : Promise.resolve({ data: null } as any),
    o.veiculo_id
      ? supabase
          .from("oportunidade_veiculos")
          .select("oportunidade:oportunidades(codigo,cliente_nome)")
          .eq("veiculo_id", o.veiculo_id as string)
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null } as any),
  ]);

  const itens = (itensRaw ?? []) as any[];
  const ids = itens.length > 0 ? itens.map((i) => i.id) : ["00000000-0000-0000-0000-000000000000"];
  const { data: links } = await supabase
    .from("orcamento_item_anexos")
    .select("orcamento_item_id,anexo_id")
    .in("orcamento_item_id", ids);

  const anexoIds = [...new Set((links ?? []).map((l: any) => l.anexo_id as string))];
  let fotos: { id: string; url: string; legenda: string | null }[] = [];
  if (anexoIds.length > 0) {
    const { data: rows } = await supabase
      .from("anexos")
      .select("id,arquivo_url,legenda,bucket")
      .in("id", anexoIds);
    const lista = (rows ?? []) as any[];
    const signed = await signFotos(lista.map((r) => ({ url: r.arquivo_url, bucket: r.bucket })));
    fotos = lista.map((r) => ({
      id: r.id,
      url: signed[r.arquivo_url] ?? r.arquivo_url,
      legenda: r.legenda ?? null,
    }));
  }

  const op = (vinculo as any)?.oportunidade ?? null;

  const blob = await gerarPdfOrcamento({
    numero: o.chamado?.codigo ?? null,
    prefixo: ve.prefixo_frota || ve.prefixo || null,
    data_orcamento: o.data_orcamento ?? null,
    modelo_chassi: ve.modelo ?? null,
    placa: ve.placa ?? null,
    quilometragem: ve.quilometragem != null ? String(ve.quilometragem) : null,
    regional: ve.regional ?? null,
    uf: ve.uf ?? null,
    cliente_nome: op?.cliente_nome ?? null,
    oportunidade_codigo: op?.codigo ?? null,
    responsavel: (perfil as any)?.nome_completo || (perfil as any)?.nome || null,
    precificado_em: (o.concluido_em ?? o.data_orcamento ?? "").slice(0, 10) || null,
    parecer: o.parecer_tecnico || null,
    itens: itens.map<OrcamentoPdfItem>((i) => ({
      tipo_servico: i.tipo_servico ?? "",
      classificacao_custo: i.classificacao_custo ?? "CUSTO_MANUTENCAO",
      valor: Number(i.valor ?? 0),
      observacao: i.observacao,
      fotos: (links ?? [])
        .filter((l: any) => l.orcamento_item_id === i.id)
        .map((l: any) => fotos.find((f) => f.id === l.anexo_id))
        .filter(Boolean)
        .map((f) => ({ url: (f as any).url, legenda: (f as any).legenda })),
    })),
  });

  await auditarGeracaoPdf("orcamento", o.chamado_id ?? orcamentoId);

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `orcamento-${o.chamado?.codigo ?? orcamentoId}.pdf`;
  a.click();
  URL.revokeObjectURL(url);
}
