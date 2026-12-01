/** Rótulos legíveis das ações registradas em auditoria e em venda_eventos. */
export const ACAO_LABEL: Record<string, string> = {
  criacao: "Criação de registro",
  status: "Alteração de status",
  alteracao: "Alteração de campo",
  upload_anexo: "Envio de anexo",
  decisao: "Decisão de aprovação",
  comentario: "Comentário",
  atribuicao: "Atribuição de responsável",
  sla_vencido: "SLA vencido",
  proposta: "Proposta de valor",
  solicitacao_aprovacao: "Solicitação de aprovação",
  conclusao: "Conclusão",
  decisao_aprovacao: "Decisão de aprovação",

  // Oportunidade (lote)
  oportunidade_criada: "Criação de oportunidade",
  veiculo_incluido: "Inclusão de veículo na oportunidade",
  veiculo_removido: "Remoção de veículo da oportunidade",
  proposta_valores: "Proposta de valores da oportunidade",
  decisao_alcada: "Decisão de alçada",
  venda_confirmada: "Confirmação de venda",

  // Financeiro
  sinal: "Sinal recebido",
  quitacao: "Quitação confirmada",

  // Contrato
  contrato_enviado: "Contrato enviado para assinatura",
  contrato_assinado: "Assinatura de contrato",

  // Preparação
  data_prevista_alterada: "Alteração de data prevista de entrega",

  // Nota fiscal e entrega
  nf_emitida: "Emissão de nota fiscal",
  entrega_agendada: "Agendamento de entrega",
  entrega_aceite: "Aceite do comprador",
  entrega_divergencia: "Divergência na entrega",
};

export const ENTIDADE_LABEL: Record<string, string> = {
  veiculo: "Veículo",
  chamado: "Chamado",
  laudo: "Orçamento",
  orcamento: "Orçamento",
  aprovacao: "Aprovação",
  oportunidade: "Oportunidade",
  recebimento: "Recebimento",
  cliente: "Cliente",
};
