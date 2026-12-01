/** Etapa 10 — acompanhamento da transferência de propriedade (prazo legal de 30 dias). */

export type TransferenciaSituacao =
  | "EM_ACOMPANHAMENTO"
  | "TRANSFERIDO"
  | "EM_ATRASO"
  | "TRATATIVA_JURIDICA";

export const SITUACAO_TRANSFERENCIA_LABEL: Record<string, string> = {
  EM_ACOMPANHAMENTO: "Em acompanhamento",
  TRANSFERIDO: "Transferido",
  EM_ATRASO: "Em atraso",
  TRATATIVA_JURIDICA: "Tratativa jurídica",
};

export const SITUACOES_TRANSFERENCIA: TransferenciaSituacao[] = [
  "EM_ACOMPANHAMENTO",
  "TRANSFERIDO",
  "EM_ATRASO",
  "TRATATIVA_JURIDICA",
];

export const MARCOS = ["D-15", "D-5", "D+1", "D+30"] as const;

export const MARCO_DESCRICAO: Record<string, string> = {
  "D-15": "15 dias antes do prazo legal",
  "D-5": "5 dias antes do prazo legal",
  "D+1": "1 dia após o vencimento",
  "D+30": "30 dias após o vencimento",
};

export const MENSAGEM_EVIDENCIA_OBRIGATORIA =
  "Anexe a consulta do DETRAN ou o comprovante de transferência.";

/** Dias restantes até o prazo limite (negativo quando vencido). */
export function diasRestantes(prazoLimite: string | null | undefined): number | null {
  if (!prazoLimite) return null;
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const alvo = new Date(`${prazoLimite}T00:00:00`);
  return Math.round((alvo.getTime() - hoje.getTime()) / 86_400_000);
}

export type SemaforoPrazo = "ok" | "atencao" | "vencido";

export function semaforoPrazo(dias: number | null): SemaforoPrazo {
  if (dias === null) return "ok";
  if (dias < 0) return "vencido";
  if (dias <= 15) return "atencao";
  return "ok";
}

export const SEMAFORO_PRAZO_CLASSE: Record<SemaforoPrazo, string> = {
  ok: "bg-status-aprovado text-status-aprovado-foreground",
  atencao: "bg-status-aguardando text-status-aguardando-foreground",
  vencido: "bg-status-reprovado text-status-reprovado-foreground",
};

export function textoDiasRestantes(dias: number | null): string {
  if (dias === null) return "—";
  if (dias < 0) return `${Math.abs(dias)} dia(s) em atraso`;
  if (dias === 0) return "vence hoje";
  return `${dias} dia(s) restante(s)`;
}

/** Criticidade para ordenar o painel: jurídico primeiro, depois atraso, depois prazo. */
export function criticidade(situacao: string, dias: number | null): number {
  if (situacao === "TRATATIVA_JURIDICA") return 0;
  if (situacao === "EM_ATRASO" || (dias !== null && dias < 0)) return 1;
  if (situacao === "TRANSFERIDO") return 3;
  return 2;
}
