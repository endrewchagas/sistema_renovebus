export type VeiculoStatusNovo =
  | "DISPONIVEL"
  | "EM_NEGOCIACAO"
  | "EM_ORCAMENTO"
  | "ORCAMENTO_CONCLUIDO"
  | "AGUARDANDO_APROVACAO"
  | "AGUARDANDO_PAGAMENTO"
  | "EM_PREPARACAO"
  | "EM_REGULARIZACAO"
  | "EM_CONTRATACAO"
  | "PRONTO_PARA_ENTREGA"
  | "ENTREGA_AGENDADA"
  | "ENTREGUE"
  | "CANCELADO";

export const VEICULO_STATUS_ORDER: VeiculoStatusNovo[] = [
  "DISPONIVEL",
  "EM_NEGOCIACAO",
  "EM_ORCAMENTO",
  "ORCAMENTO_CONCLUIDO",
  "AGUARDANDO_APROVACAO",
  "AGUARDANDO_PAGAMENTO",
  "EM_PREPARACAO",
  "EM_REGULARIZACAO",
  "EM_CONTRATACAO",
  "PRONTO_PARA_ENTREGA",
  "ENTREGA_AGENDADA",
  "ENTREGUE",
  "CANCELADO",
];

export const VEICULO_STATUS_META: Record<
  VeiculoStatusNovo,
  { label: string; bg: string; fg: string }
> = {
  DISPONIVEL:            { label: "Disponível",             bg: "bg-status-aprovado",  fg: "text-status-aprovado-foreground" },
  EM_NEGOCIACAO:         { label: "Em negociação",          bg: "bg-status-emitido",   fg: "text-status-emitido-foreground" },
  EM_ORCAMENTO:          { label: "Em orçamento",           bg: "bg-status-analise",   fg: "text-status-analise-foreground" },
  ORCAMENTO_CONCLUIDO:   { label: "Orçamento concluído",    bg: "bg-status-solicitado",fg: "text-status-solicitado-foreground" },
  AGUARDANDO_APROVACAO:  { label: "Aguardando aprovação",   bg: "bg-status-aguardando",fg: "text-status-aguardando-foreground" },
  AGUARDANDO_PAGAMENTO:  { label: "Aguardando pagamento",   bg: "bg-status-aguardando",fg: "text-status-aguardando-foreground" },
  EM_PREPARACAO:         { label: "Em preparação",          bg: "bg-status-analise",   fg: "text-status-analise-foreground" },
  EM_REGULARIZACAO:      { label: "Em regularização",       bg: "bg-status-analise",   fg: "text-status-analise-foreground" },
  EM_CONTRATACAO:        { label: "Em contratação",         bg: "bg-status-analise",   fg: "text-status-analise-foreground" },
  PRONTO_PARA_ENTREGA:   { label: "Pronto para entrega",    bg: "bg-status-emitido",   fg: "text-status-emitido-foreground" },
  ENTREGA_AGENDADA:      { label: "Entrega agendada",       bg: "bg-status-emitido",   fg: "text-status-emitido-foreground" },
  ENTREGUE:              { label: "Entregue",               bg: "bg-status-aprovado",  fg: "text-status-aprovado-foreground" },
  CANCELADO:             { label: "Cancelado",              bg: "bg-status-reprovado", fg: "text-status-reprovado-foreground" },
};

export function statusVeiculoLabel(s: string | null | undefined): string {
  if (!s) return "—";
  return VEICULO_STATUS_META[s as VeiculoStatusNovo]?.label ?? s;
}
