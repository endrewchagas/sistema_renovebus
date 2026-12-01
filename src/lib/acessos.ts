import type { Perfil } from "@/lib/perfis";
import { modoVisualizacaoAtivo } from "@/lib/modo-visualizacao";

/**
 * Fonte única de regra de acesso do sistema.
 * Nenhuma tela deve repetir lista de perfis: tudo consome este arquivo.
 */

export const TODOS_PERFIS: Perfil[] = [
  "administrador",
  "comercial",
  "gerente_comercial",
  "diretoria",
  "manutencao",
  "documentacao",
  "multas_debitos",
  "financeiro",
  "consulta",
];

const GESTAO: Perfil[] = ["gerente_comercial", "diretoria", "administrador"];
const COMERCIAL_ESCRITA: Perfil[] = ["comercial", "gerente_comercial", "administrador"];
const AREAS_TECNICAS: Perfil[] = ["manutencao", "documentacao", "multas_debitos", "financeiro"];

/* ------------------------------------------------------------------ */
/* Rota inicial por perfil                                             */
/* ------------------------------------------------------------------ */

export const ROTA_INICIAL: Record<Perfil, string> = {
  comercial: "/minha-carteira",
  gerente_comercial: "/gestao-comercial",
  diretoria: "/painel-executivo",
  manutencao: "/minha-fila/manutencao",
  documentacao: "/minha-fila/documentacao",
  multas_debitos: "/minha-fila/multas",
  financeiro: "/minha-fila/financeiro",
  administrador: "/admin/prontidao",
  consulta: "/acompanhamento",
};

export function rotaInicial(perfil: Perfil | undefined): string {
  return ROTA_INICIAL[perfil ?? "consulta"];
}

/** Fila operacional (rota /minha-fila/$area) de cada perfil técnico. */
export const AREA_FILA: Record<string, Perfil> = {
  manutencao: "manutencao",
  documentacao: "documentacao",
  multas: "multas_debitos",
  financeiro: "financeiro",
};

/* ------------------------------------------------------------------ */
/* Menu                                                                */
/* ------------------------------------------------------------------ */

export type GrupoMenu =
  | "MEU TRABALHO"
  | "GESTÃO"
  | "EXECUTIVO"
  | "OPERAÇÃO"
  | "CONSULTA"
  | "ADMINISTRAÇÃO";

export const GRUPOS: GrupoMenu[] = [
  "MEU TRABALHO",
  "GESTÃO",
  "EXECUTIVO",
  "OPERAÇÃO",
  "CONSULTA",
  "ADMINISTRAÇÃO",
];

export interface ItemMenu {
  chave: string;
  rotulo: string;
  curto: string;
  rota: string;
  grupo: GrupoMenu;
  perfis: Perfil[];
}

export const MENU: ItemMenu[] = [
  // MEU TRABALHO
  { chave: "minha-carteira", rotulo: "Minha carteira", curto: "Carteira", rota: "/minha-carteira", grupo: "MEU TRABALHO", perfis: ["comercial"] },
  { chave: "fila-manutencao", rotulo: "Minha fila", curto: "Fila", rota: "/minha-fila/manutencao", grupo: "MEU TRABALHO", perfis: ["manutencao"] },
  { chave: "fila-documentacao", rotulo: "Minha fila", curto: "Fila", rota: "/minha-fila/documentacao", grupo: "MEU TRABALHO", perfis: ["documentacao"] },
  { chave: "fila-multas", rotulo: "Minha fila", curto: "Fila", rota: "/minha-fila/multas", grupo: "MEU TRABALHO", perfis: ["multas_debitos"] },
  { chave: "fila-financeiro", rotulo: "Minha fila", curto: "Fila", rota: "/minha-fila/financeiro", grupo: "MEU TRABALHO", perfis: ["financeiro"] },
  { chave: "clientes", rotulo: "Clientes", curto: "Clientes", rota: "/clientes", grupo: "MEU TRABALHO", perfis: [...COMERCIAL_ESCRITA, "diretoria"] },

  // GESTÃO
  { chave: "gestao-comercial", rotulo: "Gestão comercial", curto: "Gestão", rota: "/gestao-comercial", grupo: "GESTÃO", perfis: ["gerente_comercial", "administrador"] },
  { chave: "aprovacoes", rotulo: "Aprovações", curto: "Aprov.", rota: "/aprovacoes", grupo: "GESTÃO", perfis: GESTAO },
  { chave: "transferencias", rotulo: "Transferências", curto: "Transf.", rota: "/transferencias", grupo: "GESTÃO", perfis: [...COMERCIAL_ESCRITA, "diretoria"] },

  // EXECUTIVO
  { chave: "painel-executivo", rotulo: "Painel executivo", curto: "Executivo", rota: "/painel-executivo", grupo: "EXECUTIVO", perfis: ["diretoria", "administrador"] },
  { chave: "dashboard", rotulo: "Indicadores", curto: "Indic.", rota: "/dashboard", grupo: "EXECUTIVO", perfis: GESTAO },

  // OPERAÇÃO
  { chave: "chamados", rotulo: "Chamados", curto: "Chamados", rota: "/chamados", grupo: "OPERAÇÃO", perfis: TODOS_PERFIS },
  { chave: "veiculos", rotulo: "Veículos", curto: "Veíc.", rota: "/veiculos", grupo: "OPERAÇÃO", perfis: TODOS_PERFIS },
  { chave: "veiculo-novo", rotulo: "Novo veículo", curto: "Novo", rota: "/veiculos/novo", grupo: "OPERAÇÃO", perfis: ["administrador"] },

  // CONSULTA
  { chave: "acompanhamento", rotulo: "Acompanhamento", curto: "Acomp.", rota: "/acompanhamento", grupo: "CONSULTA", perfis: TODOS_PERFIS },
  { chave: "auditoria", rotulo: "Auditoria", curto: "Audit.", rota: "/auditoria", grupo: "CONSULTA", perfis: ["administrador", "diretoria"] },

  // ADMINISTRAÇÃO
  { chave: "prontidao", rotulo: "Prontidão", curto: "Prontidão", rota: "/admin/prontidao", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "adm-painel-comercial", rotulo: "Painel comercial", curto: "P. Com.", rota: "/minha-carteira", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "adm-painel-manutencao", rotulo: "Painel manutenção", curto: "P. Manut.", rota: "/minha-fila/manutencao", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "adm-painel-documentacao", rotulo: "Painel documentação", curto: "P. Doc.", rota: "/minha-fila/documentacao", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "adm-painel-multas", rotulo: "Painel multas", curto: "P. Multas", rota: "/minha-fila/multas", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "adm-painel-financeiro", rotulo: "Painel financeiro", curto: "P. Fin.", rota: "/minha-fila/financeiro", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "usuarios", rotulo: "Usuários", curto: "Users", rota: "/admin/usuarios", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "importar", rotulo: "Importar base", curto: "Import.", rota: "/admin/importar-veiculos", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "alcadas", rotulo: "Alçadas", curto: "Alçadas", rota: "/admin/alcadas", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "parametros", rotulo: "Parâmetros", curto: "Parâm.", rota: "/admin/parametros", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "unidades", rotulo: "Unidades", curto: "Unid.", rota: "/admin/unidades", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "equipamentos-embarcados", rotulo: "Equipamentos embarcados", curto: "Equip.", rota: "/admin/equipamentos-embarcados", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "sla", rotulo: "Prazos de SLA", curto: "SLA", rota: "/admin/sla", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "homologacao", rotulo: "Homologação", curto: "Homolog.", rota: "/admin/homologacao", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
  { chave: "limpeza", rotulo: "Limpar testes", curto: "Limpeza", rota: "/admin/limpeza", grupo: "ADMINISTRAÇÃO", perfis: ["administrador"] },
];

export function podeVer(perfil: Perfil | undefined, chave: string): boolean {
  const item = MENU.find((m) => m.chave === chave);
  if (!item || !perfil) return false;
  return item.perfis.includes(perfil);
}

export function menuDoPerfil(perfil: Perfil | undefined): { grupo: GrupoMenu; itens: ItemMenu[] }[] {
  if (!perfil) return [];
  return GRUPOS.map((grupo) => ({
    grupo,
    itens: MENU.filter((m) => m.grupo === grupo && m.perfis.includes(perfil)),
  })).filter((g) => g.itens.length > 0);
}

/* ------------------------------------------------------------------ */
/* Permissões por entidade                                             */
/* ------------------------------------------------------------------ */

export type Acao = "ler" | "criar" | "editar" | "concluir";

export type Entidade =
  | "veiculo"
  | "oportunidade"
  | "cliente"
  | "recebimento"
  | "aprovacao"
  | "parametro"
  | "usuario"
  | "chamado:ORCAMENTO"
  | "chamado:PREPARACAO"
  | "chamado:DOCUMENTACAO"
  | "chamado:MULTAS_DEBITOS"
  | "chamado:FINANCEIRO"
  | "chamado:CONTRATO"
  | "chamado:NOTA_FISCAL"
  | "chamado:ENTREGA"
  | "chamado:ENTREGA_POSVENDA";

type Matriz = Record<Entidade, Record<Acao, Perfil[]>>;

const SO_ADMIN: Perfil[] = ["administrador"];

function chamado(area: Perfil[]): Record<Acao, Perfil[]> {
  const donos = [...area, "administrador" as Perfil];
  return { ler: TODOS_PERFIS, criar: COMERCIAL_ESCRITA, editar: donos, concluir: donos };
}

export const PERMISSOES: Matriz = {
  veiculo: {
    ler: TODOS_PERFIS,
    criar: COMERCIAL_ESCRITA,
    editar: [...COMERCIAL_ESCRITA, ...AREAS_TECNICAS],
    concluir: COMERCIAL_ESCRITA,
  },
  oportunidade: {
    ler: [...COMERCIAL_ESCRITA, "diretoria", "financeiro", "consulta"],
    criar: COMERCIAL_ESCRITA,
    editar: COMERCIAL_ESCRITA,
    concluir: ["gerente_comercial", "administrador"],
  },
  cliente: {
    ler: [...COMERCIAL_ESCRITA, "diretoria", "consulta"],
    criar: COMERCIAL_ESCRITA,
    editar: COMERCIAL_ESCRITA,
    concluir: COMERCIAL_ESCRITA,
  },
  recebimento: {
    ler: ["financeiro", ...GESTAO, "comercial", "consulta"],
    criar: ["financeiro", "administrador"],
    editar: ["financeiro", "administrador"],
    concluir: ["financeiro", "administrador"],
  },
  aprovacao: {
    ler: [...GESTAO, "comercial"],
    criar: COMERCIAL_ESCRITA,
    editar: GESTAO,
    concluir: GESTAO,
  },
  parametro: { ler: TODOS_PERFIS, criar: SO_ADMIN, editar: SO_ADMIN, concluir: SO_ADMIN },
  usuario: { ler: SO_ADMIN, criar: SO_ADMIN, editar: SO_ADMIN, concluir: SO_ADMIN },
  "chamado:ORCAMENTO": chamado(["manutencao"]),
  "chamado:PREPARACAO": chamado(["manutencao"]),
  "chamado:DOCUMENTACAO": chamado(["documentacao"]),
  "chamado:MULTAS_DEBITOS": chamado(["multas_debitos"]),
  "chamado:FINANCEIRO": chamado(["financeiro"]),
  "chamado:CONTRATO": chamado(["comercial", "gerente_comercial"]),
  "chamado:NOTA_FISCAL": chamado(["comercial", "gerente_comercial"]),
  "chamado:ENTREGA": chamado(["comercial", "gerente_comercial"]),
  "chamado:ENTREGA_POSVENDA": chamado(["comercial", "gerente_comercial"]),
};

export function podeExecutar(perfil: Perfil | undefined, entidade: Entidade, acao: Acao): boolean {
  if (!perfil) return false;
  // Modo de visualização: recurso de conferência, nunca de operação.
  if (acao !== "ler" && modoVisualizacaoAtivo()) return false;
  if (perfil === "consulta") return acao === "ler";
  return PERMISSOES[entidade]?.[acao]?.includes(perfil) ?? false;
}

/* ------------------------------------------------------------------ */
/* Guardas de rota                                                     */
/* ------------------------------------------------------------------ */

/** Perfis autorizados por rota. A ordem importa: vence o prefixo mais longo. */
export const ROTAS: { rota: string; perfis: Perfil[] }[] = [
  { rota: "/minha-carteira", perfis: ["comercial", "administrador"] },
  { rota: "/gestao-comercial", perfis: ["gerente_comercial", "administrador"] },
  { rota: "/painel-executivo", perfis: ["diretoria", "administrador"] },
  { rota: "/minha-fila/manutencao", perfis: ["manutencao", "administrador"] },
  { rota: "/minha-fila/documentacao", perfis: ["documentacao", "administrador"] },
  { rota: "/minha-fila/multas", perfis: ["multas_debitos", "administrador"] },
  { rota: "/minha-fila/financeiro", perfis: ["financeiro", "administrador"] },
  { rota: "/acompanhamento", perfis: TODOS_PERFIS },
  { rota: "/dashboard", perfis: GESTAO },
  { rota: "/clientes", perfis: [...COMERCIAL_ESCRITA, "diretoria"] },
  { rota: "/aprovacoes", perfis: [...GESTAO, "comercial"] },
  { rota: "/transferencias", perfis: [...COMERCIAL_ESCRITA, "diretoria"] },
  { rota: "/analise-preco", perfis: [...COMERCIAL_ESCRITA, "diretoria"] },
  { rota: "/orcamentos", perfis: TODOS_PERFIS },
  { rota: "/chamados", perfis: TODOS_PERFIS },
  { rota: "/veiculos/novo", perfis: ["administrador"] },
  { rota: "/veiculos", perfis: TODOS_PERFIS },
  { rota: "/auditoria", perfis: ["administrador", "diretoria"] },
  { rota: "/perfil", perfis: TODOS_PERFIS },
  { rota: "/admin", perfis: SO_ADMIN },
];

/** Perfis autorizados na rota informada (null quando a rota não é guardada). */
export function perfisDaRota(pathname: string): Perfil[] | null {
  const achado = [...ROTAS]
    .sort((a, b) => b.rota.length - a.rota.length)
    .find((r) => pathname === r.rota || pathname.startsWith(r.rota + "/"));
  return achado ? achado.perfis : null;
}

export function podeAcessarRota(perfil: Perfil | undefined, pathname: string): boolean {
  const perfis = perfisDaRota(pathname);
  if (!perfis) return true;
  if (!perfil) return false;
  return perfis.includes(perfil);
}
