export const MOTIVO_PREPARACAO_BLOQUEADA =
  "Aguardando confirmação da quitação pelo Financeiro.";

/**
 * Motivo do bloqueio da etapa 6 (Contrato).
 * O texto deve permanecer IDÊNTICO ao da RPC public.abrir_chamado_area.
 */
export const MOTIVO_CONTRATO_BLOQUEADO =
  "Contrato bloqueado — aguardando confirmação do sinal ou da quitação pelo Financeiro.";

/**
 * Motivo do bloqueio das etapas 3 (Documentação) e 4 (Multas e débitos).
 * O texto deve permanecer IDÊNTICO ao da RPC public.abrir_chamado_area.
 */
export const MOTIVO_DOCUMENTO_PENDENTE =
  "Anexe o documento do veículo (CRLV) antes de acionar esta área.";



export const CHAMADO_STATUS_LABEL: Record<string, string> = {
  ABERTO: "Aberto",
  EM_ANDAMENTO: "Em andamento",
  PENDENTE_TERCEIRO: "Pendente de terceiro",
  CONCLUIDO: "Concluído",
  CANCELADO: "Cancelado",
};

export const ITEM_STATUS_LABEL: Record<string, string> = {
  PENDENTE: "Pendente",
  EM_ANDAMENTO: "Em andamento",
  CONCLUIDO: "Concluído",
};

export const DEBITO_TIPOS = ["MULTA", "IPVA", "LICENCIAMENTO", "SEGURO", "BLOQUEIO"] as const;

export const DEBITO_TIPO_LABEL: Record<string, string> = {
  MULTA: "Multa",
  IPVA: "IPVA",
  LICENCIAMENTO: "Licenciamento",
  SEGURO: "Seguro",
  BLOQUEIO: "Bloqueio",
};

/** Progresso 0..100 de uma trilha a partir dos itens concluídos. */
export function progresso(concluidos: number, total: number, chamadoConcluido: boolean): number {
  if (chamadoConcluido) return 100;
  if (total === 0) return 0;
  return Math.round((concluidos / total) * 100);
}
