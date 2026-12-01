import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { PDF_MAX_LADO, PDF_QUALIDADE } from "@/lib/comprimir-imagem";
import logoAsset from "@/assets/logo-institucional.png.asset.json";

export interface OrcamentoPdfFoto {
  url: string;
  legenda?: string | null;
}

export interface OrcamentoPdfItem {
  tipo_servico: string;
  classificacao_custo: "CUSTO_COMERCIAL" | "CUSTO_MANUTENCAO";
  valor: number;
  observacao?: string | null;
  fotos: OrcamentoPdfFoto[];
}

export interface OrcamentoPdfData {
  numero?: string | null;
  prefixo?: string | null;
  data_orcamento?: string | null;
  modelo_chassi?: string | null;
  placa?: string | null;
  quilometragem?: string | null;
  responsavel?: string | null;
  precificado_em?: string | null;
  parecer?: string | null;
  regional?: string | null;
  uf?: string | null;
  cliente_nome?: string | null;
  oportunidade_codigo?: string | null;
  itens: OrcamentoPdfItem[];
}

const NAVY: [number, number, number] = [15, 30, 60];
const LINE: [number, number, number] = [180, 188, 200];


const LABEL_CLASSIF: Record<string, string> = {
  CUSTO_COMERCIAL: "Comercial",
  CUSTO_MANUTENCAO: "Manutenção",
};

function formatBR(iso?: string | null): string {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  if (!d) return iso;
  return `${d}/${m}/${y}`;
}

/** "444315" → "444.315 km"; mantém o texto quando não houver dígitos. */
function formatKm(v?: string | null): string {
  if (!v) return "—";
  const digitos = String(v).replace(/\D/g, "");
  if (!digitos) return String(v);
  return `${Number(digitos).toLocaleString("pt-BR")} km`;
}

function brl(n: number): string {
  return `R$ ${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

type Img = { dataUrl: string; w: number; h: number };

/** Baixa a imagem, reduz o lado maior para PDF_MAX_LADO e reexporta em JPEG PDF_QUALIDADE. */
async function loadImage(url: string): Promise<Img | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const blob = await r.blob();

    const bitmap = await createImageBitmap(blob).catch(() => null);
    if (bitmap) {
      const escala = Math.min(1, PDF_MAX_LADO / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * escala));
      const h = Math.max(1, Math.round(bitmap.height * escala));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(bitmap, 0, 0, w, h);
        bitmap.close?.();
        return { dataUrl: canvas.toDataURL("image/jpeg", PDF_QUALIDADE), w, h };
      }
      bitmap.close?.();
    }

    const dataUrl = await new Promise<string | null>((res) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result as string);
      fr.onerror = () => res(null);
      fr.readAsDataURL(blob);
    });
    if (!dataUrl) return null;
    const dims = await new Promise<{ w: number; h: number }>((res) => {
      const img = new Image();
      img.onload = () => res({ w: img.naturalWidth || 4, h: img.naturalHeight || 3 });
      img.onerror = () => res({ w: 4, h: 3 });
      img.src = dataUrl;
    });
    return { dataUrl, ...dims };
  } catch {
    return null;
  }
}

export async function gerarPdfOrcamento(d: OrcamentoPdfData): Promise<Blob> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  doc.setFont("helvetica", "normal");
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 14;
  const BOTTOM = 24;

  // Logo carregada uma única vez e reaproveitada em todas as páginas.
  const logo = await loadImage(logoAsset.url);
  const logoH = 8;
  const logoW = logo ? logoH * (logo.w / logo.h) : 0;
  const placaW = logo ? logoW + 4 : 0;
  const placaH = 12;
  const tituloX = logo ? M + placaW + 4 : M;

  const cabecalho = () => {
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, W, 22, "F");
    const x = tituloX;
    if (logo) {
      try {
        doc.setFillColor(255, 255, 255);
        doc.rect(M, (22 - placaH) / 2, placaW, placaH, "F");
        doc.addImage(logo.dataUrl, "JPEG", M + 2, (22 - logoH) / 2, logoW, logoH);
      } catch {
        /* logo inválida: segue sem imagem */
      }
    }
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12.5);
    doc.text("Orçamento de preparação", x, 11);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.text("Precificação de serviços a partir das fotos do veículo", x, 16.5);
    doc.setFontSize(8.5);
    doc.text(`Chamado ${d.numero || "—"}`, W - M, 11, { align: "right" });
    doc.text("ORC-RENOVE-001 · Rev. 00", W - M, 16, { align: "right" });
    doc.setTextColor(25, 25, 25);
  };

  let y = 0;
  const novaPagina = () => {
    doc.addPage();
    cabecalho();
    y = 30;
  };
  const garantir = (h: number) => {
    if (y + h > H - BOTTOM) novaPagina();
  };

  cabecalho();
  y = 30;

  const cliente = [d.cliente_nome, d.oportunidade_codigo].filter(Boolean).join(" · ");
  const regional = [d.regional, d.uf].filter(Boolean).join(" / ") || "—";
  const linhaRegional = cliente
    ? [
        { content: "Regional / UF", styles: { fontStyle: "bold" } },
        regional,
        { content: "Cliente / Oportunidade", styles: { fontStyle: "bold" } },
        cliente,
      ]
    : [{ content: "Regional / UF", styles: { fontStyle: "bold" } }, { content: regional, colSpan: 3 }];

  autoTable(doc, {
    startY: y,
    theme: "grid",
    styles: { font: "helvetica", fontSize: 9.5, cellPadding: 2, lineColor: LINE, textColor: 25 },
    body: [
      [
        { content: "Prefixo / Frota", styles: { fontStyle: "bold" } },
        d.prefixo || "—",
        { content: "Data do orçamento", styles: { fontStyle: "bold" } },
        formatBR(d.data_orcamento),
      ],
      [
        { content: "Modelo", styles: { fontStyle: "bold" } },
        d.modelo_chassi || "—",
        { content: "Placa", styles: { fontStyle: "bold" } },
        d.placa || "—",
      ],
      [
        { content: "Quilometragem", styles: { fontStyle: "bold" } },
        formatKm(d.quilometragem),
        { content: "Responsável", styles: { fontStyle: "bold" } },
        d.responsavel || "—",
      ],
      linhaRegional,
    ] as never,
    columnStyles: {
      0: { cellWidth: 34, fillColor: [240, 243, 248] },
      2: { cellWidth: 38, fillColor: [240, 243, 248] },
    },
    margin: { left: M, right: M },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  const tituloSecao = (txt: string) => {
    garantir(14);
    doc.setFillColor(...NAVY);
    doc.rect(M, y - 5, W - M * 2, 7.5, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text(txt.toUpperCase(), M + 2.5, y);
    doc.setTextColor(25, 25, 25);
    y += 8;
  };

  const comercial = d.itens
    .filter((i) => i.classificacao_custo === "CUSTO_COMERCIAL")
    .reduce((s, i) => s + (Number(i.valor) || 0), 0);
  const manutencao = d.itens
    .filter((i) => i.classificacao_custo === "CUSTO_MANUTENCAO")
    .reduce((s, i) => s + (Number(i.valor) || 0), 0);

  const temObs = d.itens.some((i) => (i.observacao ?? "").trim().length > 0);

  tituloSecao("Serviços orçados");
  const head = temObs
    ? [["Serviço", "Classificação", "Observação", "Valor"]]
    : [["Serviço", "Classificação", "Valor"]];
  const colunas = temObs ? 4 : 3;
  autoTable(doc, {
    startY: y,
    theme: "grid",
    head,
    body:
      d.itens.length > 0
        ? d.itens.map((i) => {
            const base = [
              i.tipo_servico || "—",
              LABEL_CLASSIF[i.classificacao_custo] ?? i.classificacao_custo,
            ];
            if (temObs) base.push(i.observacao || "");
            base.push(brl(Number(i.valor) || 0));
            return base;
          })
        : [[{ content: "Nenhum serviço orçado.", colSpan: colunas }]],
    foot: [
      [
        { content: "Subtotal comercial", colSpan: colunas - 1, styles: { halign: "right" } },
        brl(comercial),
      ],
      [
        { content: "Subtotal manutenção", colSpan: colunas - 1, styles: { halign: "right" } },
        brl(manutencao),
      ],
      [
        {
          content: "Total geral",
          colSpan: colunas - 1,
          styles: { halign: "right", fillColor: NAVY, textColor: 255 },
        },
        {
          content: brl(comercial + manutencao),
          styles: { halign: "right", fillColor: NAVY, textColor: 255 },
        },
      ],
    ] as never,
    styles: { font: "helvetica", fontSize: 8.5, cellPadding: 1.8, lineColor: LINE, textColor: 25 },
    headStyles: { fillColor: [235, 239, 246], textColor: 25, fontStyle: "bold", lineColor: LINE },
    footStyles: { fillColor: [235, 239, 246], textColor: 25, fontStyle: "bold", lineColor: LINE },
    columnStyles: temObs
      ? {
          0: { cellWidth: 60 },
          1: { cellWidth: 26, halign: "center" },
          3: { cellWidth: 28, halign: "right" },
        }
      : {
          1: { cellWidth: 30, halign: "center" },
          2: { cellWidth: 30, halign: "right" },
        },
    margin: { left: M, right: M, bottom: BOTTOM },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;

  garantir(8);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(120, 120, 120);
  doc.text(
    "Este orçamento compõe o preço sugerido de venda: preço de ata + custo de manutenção + custo comercial.",
    M,
    y,
  );
  doc.setTextColor(25, 25, 25);
  y += 8;

  // Registro fotográfico — fluxo contínuo em duas colunas
  const gap = 6;
  const cellW = (W - M * 2 - gap) / 2;
  const imgH = 44;
  const tituloH = 4.5;
  const legendaH = 5;
  const linhaH = tituloH + imgH + legendaH + 4;

  const celulas = d.itens
    .filter((i) => i.fotos.length > 0)
    .flatMap((i) =>
      i.fotos.map((f, idx) => ({
        servico: i.tipo_servico || "Sem descrição",
        valor: Number(i.valor) || 0,
        foto: f,
        indice: idx + 1,
        total: i.fotos.length,
      })),
    );

  const molduraVazia = (x: number, topo: number, largura: number) => {
    doc.setFillColor(238, 240, 244);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.3);
    doc.rect(x, topo, largura, imgH, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(130, 130, 130);
    doc.text("Imagem indisponível", x + largura / 2, topo + imgH / 2, { align: "center" });
    doc.setTextColor(25, 25, 25);
  };

  if (celulas.length > 0) {
    tituloSecao("Registro fotográfico");
    for (let i = 0; i < celulas.length; i += 2) {
      garantir(linhaH);
      const topo = y;
      const par = celulas.slice(i, i + 2);
      for (let c = 0; c < par.length; c++) {
        const cel = par[c];
        const x = M + c * (cellW + gap);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        const titulo = `${cel.servico} — ${brl(cel.valor)}`;
        const sufixo = cel.total > 1 ? ` (foto ${cel.indice} de ${cel.total})` : "";
        const larguraSufixo = sufixo ? doc.getTextWidth(sufixo) * (7.5 / 8.5) : 0;
        const linhaTitulo = (doc.splitTextToSize(titulo, cellW - larguraSufixo) as string[])[0] ?? "";
        doc.text(linhaTitulo, x, topo + 3);
        if (sufixo) {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(7.5);
          doc.text(sufixo, x + doc.getTextWidth(linhaTitulo) * (8.5 / 7.5), topo + 3);
        }

        const yImg = topo + tituloH;
        const foto = await loadImage(cel.foto.url);
        if (!foto) {
          molduraVazia(x, yImg, cellW);
        } else {
          doc.setDrawColor(...LINE);
          doc.setLineWidth(0.3);
          doc.setFillColor(245, 246, 249);
          doc.rect(x, yImg, cellW, imgH, "FD");
          const ratio = Math.min((cellW - 2) / foto.w, (imgH - 2) / foto.h);
          const w = foto.w * ratio;
          const h = foto.h * ratio;
          try {
            doc.addImage(foto.dataUrl, "JPEG", x + (cellW - w) / 2, yImg + (imgH - h) / 2, w, h);
          } catch {
            /* ignora imagem inválida */
          }
        }

        const legenda = (cel.foto.legenda ?? "").trim();
        if (legenda) {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(7.5);
          doc.setTextColor(120, 120, 120);
          const linha = (doc.splitTextToSize(legenda, cellW) as string[])[0] ?? "";
          doc.text(linha, x, yImg + imgH + 3.4);
          doc.setTextColor(25, 25, 25);
        }
      }
      y = topo + linhaH;
    }
  }

  tituloSecao("Parecer técnico");
  const parecer = d.parecer?.trim() ?? "";
  if (parecer) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    for (const line of doc.splitTextToSize(parecer, W - M * 2) as string[]) {
      garantir(6);
      doc.text(line, M, y);
      y += 4.6;
    }
  } else {
    garantir(26);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(130, 130, 130);
    doc.text("Preencher se aplicável", M, y);
    doc.setTextColor(25, 25, 25);
    y += 5;
    doc.setDrawColor(205, 210, 218);
    doc.setLineWidth(0.2);
    for (let i = 0; i < 3; i++) {
      doc.line(M, y, W - M, y);
      y += 6;
    }
  }
  y += 6;

  // Bloco de assinatura — apenas o responsável técnico
  const boxW = 90;
  const boxH = 26;
  garantir(boxH + 8);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("Responsável técnico", M, y);
  y += 5;
  const boxX = (W - boxW) / 2;
  doc.setDrawColor(...LINE);
  doc.setLineWidth(0.3);
  doc.rect(boxX, y, boxW, boxH, "S");
  doc.setDrawColor(150, 156, 166);
  doc.line(boxX + 10, y + 12, boxX + boxW - 10, y + 12);
  doc.setDrawColor(...LINE);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(d.responsavel || "—", boxX + boxW / 2, y + 16.5, { align: "center" });
  doc.setFontSize(7.5);
  doc.setTextColor(120, 120, 120);
  doc.text(
    `Responsável técnico pela precificação · ${formatBR(d.precificado_em ?? d.data_orcamento)}`,
    boxX + boxW / 2,
    y + 21,
    { align: "center" },
  );
  doc.setTextColor(25, 25, 25);
  y += boxH + 4;

  const agora = new Date();
  const emitidoEm = `Emitido em ${agora.toLocaleDateString("pt-BR")} às ${agora.toLocaleTimeString(
    "pt-BR",
    { hour: "2-digit", minute: "2-digit" },
  )}`;

  const total_pg = doc.getNumberOfPages();
  for (let p = 1; p <= total_pg; p++) {
    doc.setPage(p);
    doc.setDrawColor(...LINE);
    doc.setLineWidth(0.2);
    doc.line(M, H - 16, W - M, H - 16);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 110);
    doc.text("Documento controlado — P&G", M, H - 11.5);
    doc.text(
      d.responsavel
        ? `Precificado por ${d.responsavel}${d.precificado_em ? ` em ${formatBR(d.precificado_em)}` : ""}`
        : "Precificado por —",
      W / 2,
      H - 11.5,
      { align: "center" },
    );
    doc.text(`Página ${p} de ${total_pg}`, W - M, H - 11.5, { align: "right" });
    doc.setFontSize(7);
    doc.setTextColor(150, 150, 150);
    doc.text(
      "Documento controlado — P&G · Contém dados pessoais (LGPD). Uso restrito.",
      M,
      H - 7.5,
    );
    doc.text(emitidoEm, W - M, H - 7.5, { align: "right" });
    doc.setTextColor(25, 25, 25);
  }

  return doc.output("blob");
}
