/** Remove acentos e caixa para comparações de busca: `"João"` → `"joao"`. */
export function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/** Mantém só os dígitos: `"(11) 98421-3307"` → `"11984213307"`. */
export function onlyDigits(value: string) {
  return value.replace(/\D/g, "");
}

/** Iniciais do primeiro e último nome: `"Ana Souza"` → `"AS"`. */
export function getInitials(name: string) {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}
