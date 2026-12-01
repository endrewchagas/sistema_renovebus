export type Semaforo = "verde" | "amarelo" | "vermelho" | "encerrado" | "sem";

export const SEMAFORO_LABEL: Record<Semaforo, string> = {
  verde: "No prazo",
  amarelo: "Vence em breve",
  vermelho: "Vencido",
  encerrado: "Encerrado",
  sem: "SLA não parametrizado",
};

/** Classes de cor (dot / badge) por status do semáforo. */
export const SEMAFORO_DOT: Record<Semaforo, string> = {
  verde: "bg-status-aprovado",
  amarelo: "bg-status-aguardando",
  vermelho: "bg-status-reprovado",
  encerrado: "bg-primary",
  sem: "bg-status-aguardando",
};

export const SEMAFORO_BADGE: Record<Semaforo, string> = {
  verde: "bg-status-aprovado text-status-aprovado-foreground",
  amarelo: "bg-status-aguardando text-status-aguardando-foreground",
  vermelho: "bg-status-reprovado text-status-reprovado-foreground",
  encerrado: "bg-primary/10 text-primary",
  sem: "border border-dashed border-status-aguardando bg-status-aguardando/10 text-foreground",
};

/**
 * Semáforo do SLA: verde (no prazo), amarelo (vence em menos de 24h),
 * vermelho (vencido). Chamados encerrados não têm semáforo.
 */
export function semaforoSla(
  prazo: string | null | undefined,
  status?: string | null,
): Semaforo {
  if (status === "CONCLUIDO" || status === "CANCELADO") return "encerrado";
  if (!prazo) return "sem";
  const restante = new Date(prazo).getTime() - Date.now();
  if (Number.isNaN(restante)) return "sem";
  if (restante < 0) return "vermelho";
  if (restante < 24 * 3600 * 1000) return "amarelo";
  return "verde";
}

/**
 * Semáforo de etapa (visão comercial): verde = já executado (concluído),
 * vermelho = em aberto e fora do prazo de SLA, amarelo = em aberto dentro do prazo.
 * Sem chamado / cancelado => "sem".
 */
export function semaforoEtapa(
  status?: string | null,
  prazo?: string | null,
): Semaforo {
  if (!status || status === "CANCELADO") return "sem";
  if (status === "CONCLUIDO") return "verde";
  if (!prazo) return "amarelo";
  const restante = new Date(prazo).getTime() - Date.now();
  if (Number.isNaN(restante)) return "amarelo";
  return restante < 0 ? "vermelho" : "amarelo";
}

export const SEMAFORO_ETAPA_LABEL: Record<Semaforo, string> = {
  verde: "Executado",
  amarelo: "No prazo",
  vermelho: "Fora do prazo",
  encerrado: "Encerrado",
  sem: "Não iniciado",
};

function humaniza(ms: number): string {
  const totalMin = Math.floor(ms / 60000);
  const dias = Math.floor(totalMin / 1440);
  const horas = Math.floor((totalMin % 1440) / 60);
  const min = totalMin % 60;
  if (dias > 0) return `${dias}d ${horas}h`;
  if (horas > 0) return `${horas}h ${min}min`;
  return `${min}min`;
}

/** Texto do tempo restante ou de atraso, ex.: "faltam 5h 20min" / "atrasado 2d 3h". */
export function textoSla(
  prazo: string | null | undefined,
  status?: string | null,
): string {
  if (status === "CONCLUIDO") return "Concluído";
  if (status === "CANCELADO") return "Cancelado";
  if (!prazo) return "SLA não parametrizado para este tipo de chamado";
  const diff = new Date(prazo).getTime() - Date.now();
  if (Number.isNaN(diff)) return "Sem prazo definido";
  return diff < 0 ? `atrasado ${humaniza(-diff)}` : `faltam ${humaniza(diff)}`;
}
