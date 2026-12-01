import { supabase } from "@/integrations/supabase/client";

/**
 * Registra na trilha de auditoria a geração de um PDF que contém dados
 * pessoais. Falha silenciosa nunca: o erro é propagado ao chamador decidir.
 */
export async function auditarGeracaoPdf(
  entidadeTipo: "contrato" | "orcamento",
  entidadeId: string | null | undefined,
): Promise<void> {
  if (!entidadeId) return;
  await supabase.rpc("auditar" as any, {
    _ent_tipo: entidadeTipo,
    _ent_id: entidadeId,
    _acao: "GERACAO_PDF",
    _campo: null,
    _antes: null,
    _depois: null,
  });
}
