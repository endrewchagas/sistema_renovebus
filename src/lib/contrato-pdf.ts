import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export interface ContratoPdfVeiculo {
  prefixo?: string | null;
  placa?: string | null;
  renavam?: string | null;
  ano?: string | number | null;
  valor_individual?: number | null;
  laudo?: string | null;
}

export interface ContratoPdfData {
  numero?: string | null;
  oportunidade?: string | null;
  vendedora?: string | null;
  compradora?: string | null;
  documento?: string | null;
  tipo_cliente?: string | null;
  quantidade_veiculos?: number | null;
  valor_total?: number | null;
  forma_pagamento?: string | null;
  prazo_entrega?: string | null;
  foro?: string | null;
  observacoes?: string | null;
  veiculos: ContratoPdfVeiculo[];
}

const NAVY: [number, number, number] = [15, 30, 60];
const LINE: [number, number, number] = [180, 188, 200];

function formatBR(iso?: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  if (!d) return iso;
  return `${d}/${m}/${y}`;
}

function brl(n: number): string {
  return `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Gera a minuta do contrato (Quadro Resumo + Anexo I) em PDF. */
export function gerarPdfMinutaContrato(d: ContratoPdfData): Blob {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.setFont("times", "normal");
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 14;
  const BOTTOM = 22;

  const cabecalho = () => {
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, W, 20, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("times", "bold");
    doc.setFontSize(12.5);
    doc.text("Minuta de Contrato de Compra e Venda", M, 9);
    doc.setFont("times", "normal");
    doc.setFontSize(10);
    doc.text("Veículos desativados — documento sujeito a conferência e assinatura", M, 15.5);
    doc.setFontSize(9);
    doc.text(`Chamado ${d.numero || "—"}`, W - M, 12, { align: "right" });
    doc.setTextColor(25, 25, 25);
  };

  let y = 0;
  const novaPagina = () => {
    doc.addPage();
    cabecalho();
    y = 28;
  };
  const garantir = (h: number) => {
    if (y + h > H - BOTTOM) novaPagina();
  };
  const tituloSecao = (txt: string) => {
    garantir(14);
    doc.setFillColor(...NAVY);
    doc.rect(M, y - 5, W - M * 2, 7.5, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("times", "bold");
    doc.setFontSize(10.5);
    doc.text(txt.toUpperCase(), M + 2.5, y);
    doc.setTextColor(25, 25, 25);
    y += 8;
  };
  const finalY = () =>
    (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  cabecalho();
  y = 28;

  tituloSecao("Quadro resumo");
  autoTable(doc, {
    startY: y,
    theme: "grid",
    styles: { font: "times", fontSize: 9.5, cellPadding: 2, lineColor: LINE, textColor: 25 },
    body: [
      [
        { content: "Compradora", styles: { fontStyle: "bold" } },
        d.compradora || "—",
        { content: "Tipo de cliente", styles: { fontStyle: "bold" } },
        d.tipo_cliente === "PJ" ? "Pessoa jurídica" : d.tipo_cliente === "PF" ? "Pessoa física" : "—",
      ],
      [
        { content: "Documento", styles: { fontStyle: "bold" } },
        d.documento || "—",
        { content: "Oportunidade", styles: { fontStyle: "bold" } },
        d.oportunidade || "—",
      ],
      [
        { content: "Quantidade de veículos", styles: { fontStyle: "bold" } },
        String(d.quantidade_veiculos ?? d.veiculos.length),
        { content: "Valor total", styles: { fontStyle: "bold" } },
        brl(Number(d.valor_total ?? 0)),
      ],
      [
        { content: "Forma de pagamento", styles: { fontStyle: "bold" } },
        d.forma_pagamento || "—",
        { content: "Prazo de entrega", styles: { fontStyle: "bold" } },
        formatBR(d.prazo_entrega),
      ],
      [
        { content: "Foro", styles: { fontStyle: "bold" } },
        { content: d.foro || "—", colSpan: 3 },
      ],
    ] as never,
    columnStyles: {
      0: { cellWidth: 40, fillColor: [240, 243, 248] },
      2: { cellWidth: 38, fillColor: [240, 243, 248] },
    },
    margin: { left: M, right: M, bottom: BOTTOM },
  });
  y = finalY() + 10;

  const total = d.veiculos.reduce((s, v) => s + (Number(v.valor_individual) || 0), 0);

  tituloSecao("Anexo I — relação dos veículos");
  autoTable(doc, {
    startY: y,
    theme: "grid",
    head: [["Prefixo", "Placa", "Renavam", "Ano", "Laudo", "Valor"]],
    body:
      d.veiculos.length > 0
        ? d.veiculos.map((v) => [
            v.prefixo || "—",
            v.placa || "—",
            v.renavam || "—",
            v.ano ? String(v.ano) : "—",
            v.laudo || "—",
            brl(Number(v.valor_individual) || 0),
          ])
        : [[{ content: "Nenhum veículo vinculado à oportunidade.", colSpan: 6 }]],
    foot: [
      [
        { content: `Total (${d.veiculos.length} veículo(s))`, colSpan: 5, styles: { halign: "right" } },
        brl(total),
      ],
    ] as never,
    styles: { font: "times", fontSize: 8.5, cellPadding: 1.8, lineColor: LINE, textColor: 25 },
    headStyles: { fillColor: [235, 239, 246], textColor: 25, fontStyle: "bold", lineColor: LINE },
    footStyles: { fillColor: [235, 239, 246], textColor: 25, fontStyle: "bold", lineColor: LINE },
    columnStyles: { 5: { cellWidth: 28, halign: "right" } },
    margin: { left: M, right: M, bottom: BOTTOM },
  });
  y = finalY() + 10;

  if (d.observacoes && d.observacoes.trim()) {
    tituloSecao("Observações");
    const linhas = doc.splitTextToSize(d.observacoes.trim(), W - M * 2);
    garantir(linhas.length * 5 + 4);
    doc.setFont("times", "normal");
    doc.setFontSize(9.5);
    doc.text(linhas, M, y);
    y += linhas.length * 5 + 6;
  }

  garantir(40);
  tituloSecao("Assinaturas");
  const colW = (W - M * 2 - 10) / 2;
  doc.setDrawColor(...LINE);
  doc.line(M, y + 16, M + colW, y + 16);
  doc.line(M + colW + 10, y + 16, M + colW * 2 + 10, y + 16);
  doc.setFont("times", "normal");
  doc.setFontSize(9);
  doc.text(`Vendedora — ${d.vendedora || "—"}`, M, y + 21);
  doc.text(`Compradora — ${d.compradora || "—"}`, M + colW + 10, y + 21);

  const total_pg = doc.getNumberOfPages();
  for (let p = 1; p <= total_pg; p++) {
    doc.setPage(p);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(M, H - 14, W - M, H - 14);
    doc.setFont("times", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 110);
    doc.text(
      "Documento controlado — P&G · Contém dados pessoais (LGPD). Uso restrito.",
      M,
      H - 9.5,
    );
    doc.text(`Página ${p} de ${total_pg}`, W - M, H - 9.5, { align: "right" });
    doc.setTextColor(25, 25, 25);
  }

  return doc.output("blob");
}
