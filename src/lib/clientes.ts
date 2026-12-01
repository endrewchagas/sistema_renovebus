export type ClienteEtapa =
  | "NOVO"
  | "EM_CONTATO"
  | "PROPOSTA_ENVIADA"
  | "NEGOCIACAO"
  | "GANHO"
  | "PERDIDO";

export const ETAPAS: ClienteEtapa[] = [
  "NOVO",
  "EM_CONTATO",
  "PROPOSTA_ENVIADA",
  "NEGOCIACAO",
  "GANHO",
  "PERDIDO",
];

export const ETAPA_LABEL: Record<ClienteEtapa, string> = {
  NOVO: "Novo",
  EM_CONTATO: "Em contato",
  PROPOSTA_ENVIADA: "Proposta enviada",
  NEGOCIACAO: "Em negociação",
  GANHO: "Ganho",
  PERDIDO: "Perdido",
};

/** Classes de cor (tokens semânticos) por etapa. */
export function etapaClasse(etapa: ClienteEtapa): string {
  switch (etapa) {
    case "GANHO":
      return "bg-status-aprovado text-status-aprovado-foreground";
    case "PERDIDO":
      return "bg-status-reprovado text-status-reprovado-foreground";
    case "NEGOCIACAO":
      return "bg-status-analise text-status-analise-foreground";
    case "PROPOSTA_ENVIADA":
      return "bg-status-aguardando text-status-aguardando-foreground";
    case "EM_CONTATO":
      return "bg-status-solicitado text-status-solicitado-foreground";
    default:
      return "bg-status-rascunho text-status-rascunho-foreground";
  }
}

export type InteresseSituacao = "INTERESSE" | "PROPOSTA" | "FECHADO" | "DESCARTADO";

export const SITUACAO_LABEL: Record<InteresseSituacao, string> = {
  INTERESSE: "Interesse",
  PROPOSTA: "Proposta",
  FECHADO: "Fechado",
  DESCARTADO: "Descartado",
};

export const UFS = [
  "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB",
  "PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO",
];

export function apenasDigitos(v: string): string {
  return (v || "").replace(/\D/g, "");
}

/** Máscara progressiva de CPF (11) ou CNPJ (14). */
export function mascaraDocumento(v: string): string {
  const d = apenasDigitos(v).slice(0, 14);
  if (d.length <= 11) {
    return d
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3-$4");
  }
  return d
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/^(\d{2})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3/$4")
    .replace(/^(\d{2})\.(\d{3})\.(\d{3})\/(\d{4})(\d)/, "$1.$2.$3/$4-$5");
}

/**
 * Documento mascarado para uso em LISTAS (LGPD — minimização de dados).
 * CPF -> ***.456.789-**  |  CNPJ -> **.345.678/0001-**
 * Fichas individuais continuam exibindo o documento completo.
 */
export function mascararDocumento(v: string | null | undefined): string {
  const d = apenasDigitos(v || "");
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  return d ? "•••" : "";
}

export function mascaraTelefone(v: string): string {
  const d = apenasDigitos(v).slice(0, 11);
  if (d.length <= 10) {
    return d.replace(/^(\d{2})(\d)/, "($1) $2").replace(/^\((\d{2})\) (\d{4})(\d)/, "($1) $2-$3");
  }
  return d.replace(/^(\d{2})(\d)/, "($1) $2").replace(/^\((\d{2})\) (\d{5})(\d)/, "($1) $2-$3");
}

export function documentoValido(v: string | null | undefined): boolean {
  const d = apenasDigitos(v || "");
  return d.length === 0 || d.length === 11 || d.length === 14;
}

function sequenciaRepetida(d: string): boolean {
  return /^(\d)\1+$/.test(d);
}

/** Valida CPF pelos dígitos verificadores (módulo 11). */
export function cpfValido(v: string | null | undefined): boolean {
  const d = apenasDigitos(v || "");
  if (d.length !== 11 || sequenciaRepetida(d)) return false;
  for (const [inicio, pos] of [[9, 10] as const, [10, 11] as const]) {
    let soma = 0;
    for (let i = 0; i < inicio; i++) soma += Number(d[i]) * (pos - i);
    const resto = (soma * 10) % 11 % 10;
    if (resto !== Number(d[inicio])) return false;
  }
  return true;
}

/** Valida CNPJ pelos dígitos verificadores (módulo 11). */
export function cnpjValido(v: string | null | undefined): boolean {
  const d = apenasDigitos(v || "");
  if (d.length !== 14 || sequenciaRepetida(d)) return false;
  const calc = (tam: number) => {
    let soma = 0;
    let peso = tam - 7;
    for (let i = 0; i < tam; i++) {
      soma += Number(d[i]) * peso;
      peso = peso - 1 < 2 ? 9 : peso - 1;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return calc(12) === Number(d[12]) && calc(13) === Number(d[13]);
}

/** Valida o documento conforme o tipo escolhido. Vazio continua permitido. */
export function documentoValidoPorTipo(
  v: string | null | undefined,
  tipo: string | null | undefined,
): boolean {
  const d = apenasDigitos(v || "");
  if (d.length === 0) return true;
  return tipo === "PJ" ? cnpjValido(d) : cpfValido(d);
}

export function erroDocumento(tipo: string | null | undefined): string {
  return tipo === "PJ" ? "CNPJ inválido — confira os dígitos." : "CPF inválido — confira os dígitos.";
}

/** Mensagem padrão para violação do índice único de documento. */
export const ERRO_DOCUMENTO_DUPLICADO =
  "Já existe um cliente cadastrado com este CPF/CNPJ. Procure o Gerente Comercial para consultar o registro.";

export function ehErroDocumentoDuplicado(e: any): boolean {
  return e?.code === "23505" && String(e?.message ?? "").includes("clientes_documento_unico");
}


export function emailValido(v: string | null | undefined): boolean {
  if (!v) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());
}

/** Perfis que enxergam e gerenciam toda a carteira. */
export const PERFIS_GESTAO = ["gerente_comercial", "diretoria", "administrador"] as const;
export const PERFIS_COMERCIAL = ["comercial", ...PERFIS_GESTAO] as const;

export function ehGestao(perfil: string | undefined): boolean {
  return !!perfil && (PERFIS_GESTAO as readonly string[]).includes(perfil);
}

export function podeUsarClientes(perfil: string | undefined): boolean {
  return !!perfil && (PERFIS_COMERCIAL as readonly string[]).includes(perfil);
}

export function veiculoRotulo(v: {
  prefixo_frota?: string | null;
  prefixo?: string | null;
  placa?: string | null;
  modelo?: string | null;
}): string {
  const prefixo = v.prefixo_frota || v.prefixo || "—";
  return [prefixo, v.placa, v.modelo].filter(Boolean).join(" · ");
}
