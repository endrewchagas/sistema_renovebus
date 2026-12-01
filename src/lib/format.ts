const BRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const KM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const INT = new Intl.NumberFormat("pt-BR");
const DATE = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const DATETIME = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatBRL(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value.replace(/\./g, "").replace(",", ".")) : value;
  if (n == null || !Number.isFinite(n)) return BRL.format(0);
  return BRL.format(n);
}

export function formatKM(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(String(value).replace(/\D/g, "")) : value;
  if (n == null || !Number.isFinite(n)) return "—";
  return `${KM.format(n)} km`;
}

export function formatInt(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : value;
  if (n == null || !Number.isFinite(n)) return "—";
  return INT.format(n);
}

/** DD/MM/AAAA. Aceita string ISO ou Date; retorna "—" quando vazio. */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value.length === 10 ? value + "T00:00:00" : value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return DATE.format(d);
}

/** DD/MM/AAAA HH:mm. */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return DATETIME.format(d);
}

/** Diferença em dias inteiros entre agora e uma data ISO. */
export function diasDesde(iso: string | null | undefined): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.floor((Date.now() - t) / 86_400_000));
}
