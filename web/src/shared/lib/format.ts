const priceFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Converte centavos (inteiro) em reais com 2 casas: `117700` → `R$ 1.177,00`. */
export function formatPrice(cents: number) {
  return priceFormatter.format(cents / 100);
}

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const timeFormatter = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
});

/** `"2026-05-12T13:02:00"` → `12/05/2026`. */
export function formatDate(isoDate: string) {
  return dateFormatter.format(new Date(isoDate));
}

/** `"2026-05-12T13:02:00"` → `12/05/2026 às 13:02`. */
export function formatDateTime(isoDate: string) {
  const date = new Date(isoDate);
  return `${dateFormatter.format(date)} às ${timeFormatter.format(date)}`;
}

/** Formata telefone BR a partir dos dígitos: `"11984213307"` → `(11) 98421-3307`. */
export function formatPhone(digits: string) {
  const match = digits.match(/^(\d{2})(\d{4,5})(\d{4})$/);
  return match ? `(${match[1]}) ${match[2]}-${match[3]}` : digits;
}

const shortDateFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
});

/** `"2026-12-06T10:42:00"` → `06/12 · 10:42`. */
export function formatShortDateTime(isoDate: string) {
  const date = new Date(isoDate);
  return `${shortDateFormatter.format(date)} · ${timeFormatter.format(date)}`;
}
