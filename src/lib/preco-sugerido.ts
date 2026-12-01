/**
 * Regra de formação do preço sugerido de venda.
 *
 * [VALIDAR COM BRUNO] Presunção atual (a confirmar):
 *   preço sugerido = preço de ata + custo de manutenção orçado + custo comercial orçado
 *
 * A fórmula está parametrizada: basta alterar COMPOSICAO_PRECO_SUGERIDO abaixo
 * caso apenas um dos tipos de custo deva compor o preço.
 */
export interface ComposicaoPrecoSugerido {
  /** Inclui o custo de manutenção orçado no preço sugerido. */
  incluirCustoManutencao: boolean;
  /** Inclui o custo comercial orçado no preço sugerido. */
  incluirCustoComercial: boolean;
}

export const COMPOSICAO_PRECO_SUGERIDO: ComposicaoPrecoSugerido = {
  incluirCustoManutencao: true,
  incluirCustoComercial: true,
};

export interface BasePreco {
  precoAta: number;
  custoManutencao: number;
  custoComercial: number;
}

/** Custo de preparação total = manutenção + comercial. */
export function custoPreparacaoTotal(b: BasePreco): number {
  return b.custoManutencao + b.custoComercial;
}

export function calcularPrecoSugerido(
  b: BasePreco,
  regra: ComposicaoPrecoSugerido = COMPOSICAO_PRECO_SUGERIDO,
): number {
  return (
    b.precoAta +
    (regra.incluirCustoManutencao ? b.custoManutencao : 0) +
    (regra.incluirCustoComercial ? b.custoComercial : 0)
  );
}

/** Texto legível da fórmula em uso, para exibir na tela. */
export function descricaoPrecoSugerido(
  regra: ComposicaoPrecoSugerido = COMPOSICAO_PRECO_SUGERIDO,
): string {
  const partes = ["preço de ata"];
  if (regra.incluirCustoManutencao) partes.push("custo de manutenção orçado");
  if (regra.incluirCustoComercial) partes.push("custo comercial orçado");
  return `Preço sugerido = ${partes.join(" + ")}.`;
}
