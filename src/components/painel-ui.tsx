import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { EstadoVazio as EstadoVazioBase } from "@/components/ui/estado-vazio";
import { EsqueletoTabela } from "@/components/ui/esqueleto-tabela";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** Blocos visuais reutilizados pelas telas de trabalho de cada perfil. */

export type TomKpi = "neutro" | "atencao" | "critico" | "positivo";

const TOM_CLASSE: Record<TomKpi, string> = {
  neutro: "text-foreground",
  atencao: "text-status-aguardando",
  critico: "text-destructive",
  positivo: "text-status-aprovado",
};

export function Kpi({
  rotulo,
  valor,
  detalhe,
  tom = "neutro",
  carregando,
}: {
  rotulo: string;
  valor: ReactNode;
  detalhe?: string;
  tom?: TomKpi;
  carregando?: boolean;
}) {
  return (
    <Card className="p-3 sm:p-4">
      <p className="text-[11px] font-bold uppercase leading-tight tracking-wide text-muted-foreground">
        {rotulo}
      </p>
      {carregando ? (
        <Skeleton className="mt-2 h-8 w-20" />
      ) : (
        <p className={cn("mt-1 text-xl font-bold tabular sm:text-3xl", TOM_CLASSE[tom])}>{valor}</p>
      )}
      {detalhe && (
        <p className="mt-1 truncate text-xs text-muted-foreground" title={detalhe}>
          {detalhe}
        </p>
      )}
    </Card>
  );
}

export function KpiGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>;
}


export function Secao({
  titulo,
  descricao,
  acoes,
  children,
}: {
  titulo: string;
  descricao?: string;
  acoes?: ReactNode;
  children: ReactNode;
}) {
  const id = titulo.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return (
    <section aria-labelledby={id} className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 id={id} className="text-lg font-bold text-foreground">
            {titulo}
          </h2>
          {descricao && <p className="text-sm text-muted-foreground">{descricao}</p>}
        </div>
        {acoes}
      </div>
      {children}
    </section>
  );
}

export function EstadoVazio({ mensagem, acao }: { mensagem: string; acao?: ReactNode }) {
  return (
    <Card>
      <EstadoVazioBase titulo={mensagem} acao={acao} />
    </Card>
  );
}

export function CarregandoBloco() {
  return (
    <Card>
      <EsqueletoTabela linhas={3} />
    </Card>
  );
}

export function Tabela({ cabecalho, children }: { cabecalho: ReactNode[]; children: ReactNode }) {
  return (
    <Card className="p-0">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-secondary text-left">
            <tr className="border-b border-border">
              {cabecalho.map((c, i) => (
                <th
                  key={i}
                  className="h-11 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </Card>
  );
}

export function Linha({ children }: { children: ReactNode }) {
  return (
    <tr className="border-t border-border align-middle transition-colors duration-150 motion-reduce:transition-none hover:bg-accent [&>td]:h-11 [&>td]:px-3 [&>td]:py-2">
      {children}
    </tr>
  );
}


/** Item de lista em cartão usado no lugar da tabela abaixo de 768px. */
export interface CartaoItem {
  id: string;
  /** Identificador em negrito, primeira linha. */
  titulo: ReactNode;
  /** Descrição atenuada, segunda linha. */
  descricao?: ReactNode;
  /** Chips de status e prazo, terceira linha. */
  chips?: ReactNode;
  /** Ação principal, rodapé em largura total. */
  acao?: ReactNode;
}

export function ListaCartoes({ itens }: { itens: CartaoItem[] }) {
  return (
    <div className="space-y-3">
      {itens.map((i) => (
        <Card key={i.id} className="p-4">
          <p className="break-words text-base font-bold text-foreground">{i.titulo}</p>
          {i.descricao ? (
            <p className="mt-1 break-words text-sm text-muted-foreground">{i.descricao}</p>
          ) : null}
          {i.chips ? <div className="mt-2 flex flex-wrap items-center gap-2">{i.chips}</div> : null}
          {i.acao ? (
            <div className="mt-3 [&>*]:h-11 [&>*]:w-full">{i.acao}</div>
          ) : null}
        </Card>
      ))}
    </div>
  );
}

/**
 * Tabela a partir de 768px, lista de cartões abaixo disso.
 * Mesmos dados nas duas formas — apenas apresentação.
 */
export function TabelaResponsiva({
  cabecalho,
  cartoes,
  children,
}: {
  cabecalho: ReactNode[];
  cartoes: CartaoItem[];
  children: ReactNode;
}) {
  return (
    <>
      <div className="hidden md:block">
        <Tabela cabecalho={cabecalho}>{children}</Tabela>
      </div>
      <div className="md:hidden">
        <ListaCartoes itens={cartoes} />
      </div>
    </>
  );
}

/** Barra de filtros: coluna no celular, linha a partir de 768px. */
export function BarraFiltros({ children }: { children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-3 p-4 md:flex-row md:flex-wrap md:items-center [&>*]:w-full md:[&>*]:w-auto">
      {children}
    </Card>
  );
}
