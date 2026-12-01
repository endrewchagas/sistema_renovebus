import type { QueryClient } from "@tanstack/react-query";

/**
 * Prefixos de chave afetados por qualquer mudança de etapa do processo.
 * A invalidação é por prefixo: ["carteira"] atinge ["carteira","execucao"] etc.
 */
export const CHAVES_PROCESSO = [
  "carteira",
  "fila-area",
  "gestao",
  "executivo",
  "consulta",
  "veiculo",
  "veiculos",
  "chamado",
  "chamados",
  "transferencias",
  "aprovacoes",
  "analise-preco",
  "oportunidades",
  "orcamento",
  "manutencao",
  "dashboard",
  "notificacoes",
] as const;

/**
 * Invalida de uma vez todos os painéis e telas afetados por uma mudança de
 * etapa (conclusão de chamado, acionamento de área, aprovação, venda…).
 */
export function invalidarProcesso(qc: QueryClient) {
  return Promise.all(
    CHAVES_PROCESSO.map((chave) => qc.invalidateQueries({ queryKey: [chave] })),
  );
}

/** Prefixos afetados por mudanças no cadastro/relacionamento de clientes. */
export const CHAVES_CLIENTE = ["clientes", "cliente", "carteira", "gestao", "executivo"] as const;

export function invalidarCliente(qc: QueryClient) {
  return Promise.all(
    CHAVES_CLIENTE.map((chave) => qc.invalidateQueries({ queryKey: [chave] })),
  );
}
