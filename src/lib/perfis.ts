export type Perfil =
  | "administrador"
  | "comercial"
  | "gerente_comercial"
  | "diretoria"
  | "manutencao"
  | "documentacao"
  | "multas_debitos"
  | "financeiro"
  | "consulta";

export const PERFIL_LABEL: Record<Perfil, string> = {
  administrador: "Administrador",
  comercial: "Comercial",
  gerente_comercial: "Gerente Comercial",
  diretoria: "Diretoria",
  manutencao: "Manutenção",
  documentacao: "Documentação",
  multas_debitos: "Multas e Débitos",
  financeiro: "Financeiro",
  consulta: "Consulta",
};

export type AreaEdicao =
  | "comercial"
  | "manutencao"
  | "documentacao"
  | "multas_debitos"
  | "financeiro"
  | "diretoria"
  | "admin";

/** Área editável associada ao perfil (para gating de campos). */
export function perfilArea(perfil: Perfil): AreaEdicao | null {
  switch (perfil) {
    case "administrador":
      return "admin";
    case "comercial":
    case "gerente_comercial":
      return "comercial";
    case "manutencao":
      return "manutencao";
    case "documentacao":
      return "documentacao";
    case "multas_debitos":
      return "multas_debitos";
    case "financeiro":
      return "financeiro";
    case "diretoria":
      return "diretoria";
    case "consulta":
      return null;
  }
}

export function podeEditar(perfil: Perfil | undefined, area: AreaEdicao): boolean {
  if (!perfil) return false;
  if (perfil === "administrador") return true;
  if (perfil === "consulta") return false;
  return perfilArea(perfil) === area;
}
