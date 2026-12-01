import type { AreaEdicao } from "@/lib/perfis";

/** Tipos de chamado que representam etapas do processo de venda. */
export type ChamadoTipo =
  | "ORCAMENTO"
  | "ORCAMENTO_REVISAO"
  | "RETIRADA_EMBARCADOS"
  | "DOCUMENTACAO"
  | "MULTAS_DEBITOS"
  | "FINANCEIRO"
  | "PREPARACAO"
  | "CONTRATO"
  | "NOTA_FISCAL"
  | "ENTREGA"
  | "ENTREGA_POSVENDA";

export type EtapaChave =
  | "orcamento"
  | "retirada_embarcados"
  | "analise_preco"
  | "documentacao"
  | "multas_debitos"
  | "financeiro"
  | "contrato"
  | "preparacao"
  | "nota_fiscal"
  | "entrega"
  | "transferencia";

export type EtapaEscopo = "VEICULO" | "OPORTUNIDADE";

/** Rótulo de exibição da área responsável. */
export const AREA_ROTULO: Record<AreaEdicao, string> = {
  comercial: "Comercial",
  manutencao: "Manutenção",
  documentacao: "Documentação",
  multas_debitos: "Multas e Débitos",
  financeiro: "Financeiro",
  diretoria: "Diretoria",
  admin: "Admin",
};

export interface EtapaProcesso {
  /** Ordem formal da etapa. Valores fracionários indicam etapa intercalada (ex.: 2A). */
  numero: number;
  /** Rótulo do número exibido na régua (ex.: "2A"); quando ausente, use `numero`. */
  numeroRotulo?: string;
  chave: EtapaChave;
  rotulo: string;
  /** Tipo de chamado correspondente; null quando a etapa não gera chamado. */
  tipoChamado: ChamadoTipo | null;
  /** Escopo do registro: por unidade (veículo) ou uma vez por lote (oportunidade). */
  escopo: EtapaEscopo;
  /** Área responsável pela execução da etapa. */
  area: AreaEdicao;
  /** true quando a etapa roda em paralelo com outras. */
  paralela: boolean;
  /**
   * Etapas anteriores na ordem oficial do processo.
   * Campo DOCUMENTAL: as regras de bloqueio continuam nas telas e no banco.
   */
  dependeDe: EtapaChave[];
}

/**
 * Fonte única das 10 etapas do processo de venda (ordem oficial validada pelo P&G).
 * As telas devem consumir esta constante em vez de repetir listas.
 */
export const ETAPAS: EtapaProcesso[] = [
  {
    numero: 1,
    chave: "orcamento",
    escopo: "VEICULO",
    rotulo: "Orçamento",
    tipoChamado: "ORCAMENTO",
    area: "manutencao",
    paralela: false,
    dependeDe: [],
  },
  {
    numero: 2,
    chave: "analise_preco",
    escopo: "OPORTUNIDADE",
    rotulo: "Análise de preço e aprovação",
    tipoChamado: null,
    area: "comercial",
    paralela: false,
    dependeDe: ["orcamento"],
  },
  {
    numero: 2.5,
    numeroRotulo: "2A",
    chave: "retirada_embarcados",
    escopo: "VEICULO",
    rotulo: "Retirada de itens embarcados",
    tipoChamado: "RETIRADA_EMBARCADOS",
    area: "manutencao",
    paralela: true,
    dependeDe: [],
  },
  {
    numero: 3,
    chave: "documentacao",
    escopo: "VEICULO",
    rotulo: "Documentação",
    tipoChamado: "DOCUMENTACAO",
    area: "documentacao",
    paralela: true,
    dependeDe: ["analise_preco"],
  },
  {
    numero: 4,
    chave: "multas_debitos",
    escopo: "VEICULO",
    rotulo: "Multas e débitos",
    tipoChamado: "MULTAS_DEBITOS",
    area: "multas_debitos",
    paralela: true,
    dependeDe: ["analise_preco"],
  },
  {
    numero: 5,
    chave: "financeiro",
    escopo: "OPORTUNIDADE",
    rotulo: "Financeiro (sinal e quitação)",
    tipoChamado: "FINANCEIRO",
    area: "financeiro",
    paralela: true,
    dependeDe: ["analise_preco"],
  },
  {
    numero: 6,
    chave: "contrato",
    escopo: "OPORTUNIDADE",
    rotulo: "Contrato",
    tipoChamado: "CONTRATO",
    area: "comercial",
    paralela: false,
    dependeDe: ["financeiro"],
  },
  {
    numero: 7,
    chave: "preparacao",
    escopo: "VEICULO",
    rotulo: "Preparação",
    tipoChamado: "PREPARACAO",
    area: "manutencao",
    paralela: true,
    dependeDe: ["financeiro"],
  },
  {
    numero: 8,
    chave: "nota_fiscal",
    escopo: "VEICULO",
    rotulo: "Nota fiscal",
    tipoChamado: "NOTA_FISCAL",
    area: "comercial",
    paralela: false,
    dependeDe: ["documentacao", "multas_debitos", "preparacao", "contrato"],
  },
  {
    numero: 9,
    chave: "entrega",
    escopo: "VEICULO",
    rotulo: "Entrega",
    tipoChamado: "ENTREGA",
    area: "comercial",
    paralela: false,
    dependeDe: ["nota_fiscal"],
  },
  {
    numero: 10,
    chave: "transferencia",
    escopo: "VEICULO",
    rotulo: "Transferência de propriedade",
    tipoChamado: "ENTREGA_POSVENDA",
    area: "comercial",
    paralela: false,
    dependeDe: ["entrega"],
  },
];

export const ETAPA_POR_CHAVE: Record<EtapaChave, EtapaProcesso> = Object.fromEntries(
  ETAPAS.map((e) => [e.chave, e]),
) as Record<EtapaChave, EtapaProcesso>;

/** Etapas que geram chamado, na ordem formal do processo. */
export const ETAPAS_COM_CHAMADO = ETAPAS.filter((e) => e.tipoChamado !== null);

export const TIPOS_CHAMADO_ORDEM: ChamadoTipo[] = ETAPAS_COM_CHAMADO.map(
  (e) => e.tipoChamado as ChamadoTipo,
);

/**
 * Tipos de chamado que são VARIANTES de uma etapa existente, não posições novas na régua.
 * ORCAMENTO_REVISAO pertence à etapa 1 (Orçamento).
 */
export const CHAMADO_TIPO_VARIANTE: Partial<Record<ChamadoTipo, { rotulo: string; etapa: EtapaChave }>> = {
  ORCAMENTO_REVISAO: { rotulo: "Revisão de orçamento", etapa: "orcamento" },
};

export function etapaPorTipoChamado(tipo: string | null | undefined): EtapaProcesso | undefined {
  if (!tipo) return undefined;
  const variante = CHAMADO_TIPO_VARIANTE[tipo as ChamadoTipo];
  if (variante) return ETAPA_POR_CHAVE[variante.etapa];
  return ETAPAS.find((e) => e.tipoChamado === tipo);
}

export function rotuloTipoChamado(tipo: string | null | undefined): string {
  const variante = tipo ? CHAMADO_TIPO_VARIANTE[tipo as ChamadoTipo] : undefined;
  if (variante) return variante.rotulo;
  return etapaPorTipoChamado(tipo)?.rotulo ?? (tipo ? tipo.replaceAll("_", " ") : "—");
}

