import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export type CenarioId = "LOTE_3" | "UNITARIO" | "TRAVADO" | "TRANSFERENCIA_ATRASADA";

export interface CenarioDef {
  id: CenarioId;
  titulo: string;
  descricao: string;
  onde: string;
}

export const CENARIOS: CenarioDef[] = [
  {
    id: "LOTE_3",
    titulo: "Lote com 3 veículos (PJ) acima da alçada",
    descricao:
      "Cliente PJ com oportunidade de 3 veículos, orçamentos concluídos e desconto de lote acima da alçada do vendedor.",
    onde: "Oportunidades → aprovação pendente em /aprovacoes.",
  },
  {
    id: "UNITARIO",
    titulo: "Venda unitária (PF) dentro da alçada",
    descricao: "Cliente PF com oportunidade de 1 veículo e desconto dentro do limite do vendedor.",
    onde: "Painel comercial → veículo em negociação.",
  },
  {
    id: "TRAVADO",
    titulo: "Lote travado por bloqueio de débito",
    descricao:
      "Oportunidade de 2 veículos em que um está com bloqueio impeditivo de transferência, para testar a entrega parcial.",
    onde: "Chamados de Multas e Débitos do lote gerado.",
  },
  {
    id: "TRANSFERENCIA_ATRASADA",
    titulo: "Transferência atrasada (45 dias)",
    descricao:
      "Veículo entregue há 45 dias sem transferência de propriedade, com a régua de alertas já vencida.",
    onde: "Tela /transferencias, faixa de criticidade em atraso.",
  },
];

export interface CasoTeste {
  id: string;
  etapa: string;
  perfil: string;
  descricao: string;
  esperado: string;
}

export const CASOS: CasoTeste[] = [
  {
    id: "C01",
    etapa: "1. Negociação / alçada",
    perfil: "Comercial",
    descricao: "O próprio vendedor tenta aprovar o desconto que ele mesmo solicitou.",
    esperado: "Recusado. Apenas Gerente Comercial ou Diretoria decidem, conforme o nível da alçada.",
  },
  {
    id: "C02",
    etapa: "5. Financeiro → 7. Preparação",
    perfil: "Comercial",
    descricao: "Acionar a Preparação com apenas o sinal registrado, sem a quitação.",
    esperado: "Recusado com a mensagem de aguardar a confirmação da quitação pelo Financeiro.",
  },
  {
    id: "C03",
    etapa: "7. Preparação",
    perfil: "Manutenção",
    descricao: "Concluir a preparação com um item executado sem evidência fotográfica.",
    esperado: "Recusado, informando a quantidade de itens executados sem foto.",
  },
  {
    id: "C04",
    etapa: "7. Preparação",
    perfil: "Manutenção",
    descricao: "Concluir a preparação sem informar a data prevista de entrega.",
    esperado: "Recusado, exigindo a data prevista antes da conclusão.",
  },
  {
    id: "C05",
    etapa: "8. Nota fiscal",
    perfil: "Comercial",
    descricao: "Abrir a nota fiscal com o contrato ainda sem assinatura das duas partes.",
    esperado: "Recusado, listando o que falta (assinaturas e PDF do contrato assinado).",
  },
  {
    id: "C06",
    etapa: "8. Nota fiscal",
    perfil: "Comercial",
    descricao: "Abrir a nota fiscal de um veículo com bloqueio impeditivo de débito (cenário TRAVADO).",
    esperado:
      "Recusado apenas para o veículo bloqueado; os demais veículos do lote abrem normalmente (entrega parcial).",
  },
  {
    id: "C07",
    etapa: "9. Entrega",
    perfil: "Comercial",
    descricao: "Concluir a entrega com um item do checklist em branco.",
    esperado: "Recusado, indicando os itens pendentes do checklist de entrega.",
  },
  {
    id: "C08",
    etapa: "8. Nota fiscal",
    perfil: "Comercial",
    descricao: "Emitir a nota fiscal em data diferente da agendada.",
    esperado: "Sistema exige justificativa antes de aceitar a data divergente.",
  },
  {
    id: "C09",
    etapa: "9. Entrega",
    perfil: "Comercial",
    descricao: "Concluir a entrega registrando divergência em relação ao previsto.",
    esperado: "Entrega aceita e notificação enviada ao Comercial e à Manutenção.",
  },
  {
    id: "C10",
    etapa: "9 → 10",
    perfil: "Sistema",
    descricao: "Concluir a entrega de um veículo.",
    esperado:
      "A etapa 10 (transferência de propriedade) abre automaticamente com prazo de 30 dias e régua de alertas.",
  },
  {
    id: "C11",
    etapa: "Transversal",
    perfil: "Consulta",
    descricao: "Perfil Consulta tenta editar qualquer área do sistema.",
    esperado: "Recusado. O perfil Consulta é somente leitura em todas as áreas.",
  },
  {
    id: "C12",
    etapa: "4. Multas e débitos",
    perfil: "Documentação",
    descricao: "Perfil Documentação tenta concluir um chamado de Multas e Débitos.",
    esperado: "Recusado. Apenas o perfil Multas e Débitos conclui esse chamado.",
  },
];

export type Resultado = "" | "OK" | "FALHOU" | "NA";

export const RESULTADO_LABEL: Record<Exclude<Resultado, "">, string> = {
  OK: "Conforme",
  FALHOU: "Falhou",
  NA: "Não aplicável",
};

export interface RegistroCaso {
  resultado: Resultado;
  observacao: string;
}

export type RegistroMap = Record<string, RegistroCaso>;

const NAVY: [number, number, number] = [15, 30, 60];

export function exportarRoteiroPdf(registros: RegistroMap, executor: string) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const agora = new Date();
  const data = agora.toLocaleDateString("pt-BR");
  const hora = agora.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

  doc.setFillColor(...NAVY);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 64, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text("Roteiro de homologação — Venda de veículos", 40, 28);
  doc.setFontSize(10);
  doc.text(`Executado por ${executor || "—"} em ${data} às ${hora}`, 40, 46);
  doc.setTextColor(0, 0, 0);

  const total = CASOS.length;
  const ok = CASOS.filter((c) => registros[c.id]?.resultado === "OK").length;
  const falhou = CASOS.filter((c) => registros[c.id]?.resultado === "FALHOU").length;
  const na = CASOS.filter((c) => registros[c.id]?.resultado === "NA").length;
  const pendente = total - ok - falhou - na;

  doc.setFontSize(10);
  doc.text(
    `Total de casos: ${total}  •  Conformes: ${ok}  •  Falhas: ${falhou}  •  Não aplicáveis: ${na}  •  Pendentes: ${pendente}`,
    40,
    86,
  );

  autoTable(doc, {
    startY: 100,
    head: [["#", "Etapa / Perfil", "Caso", "Resultado esperado", "Observado", "Observação"]],
    body: CASOS.map((c) => {
      const r = registros[c.id];
      return [
        c.id,
        `${c.etapa}\n${c.perfil}`,
        c.descricao,
        c.esperado,
        r?.resultado ? RESULTADO_LABEL[r.resultado] : "Pendente",
        r?.observacao ?? "",
      ];
    }),
    styles: { fontSize: 8, cellPadding: 4, valign: "top" },
    headStyles: { fillColor: NAVY, textColor: 255, fontSize: 8 },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: 78 },
      2: { cellWidth: 130 },
      3: { cellWidth: 130 },
      4: { cellWidth: 58 },
      5: { cellWidth: 90 },
    },
  });

  doc.save(`roteiro-homologacao-${agora.toISOString().slice(0, 10)}.pdf`);
}
