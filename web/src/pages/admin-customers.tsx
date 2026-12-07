import { useState } from "react";
import { adminCustomers } from "../shared/data/admin-customers";
import { formatPhone } from "../shared/lib/format";
import { getInitials, normalizeSearch, onlyDigits } from "../shared/lib/text";
import { Avatar, SearchInput } from "../shared/ui";

const headCell =
  "py-3 text-left font-ui text-label font-semibold text-muted first:pl-6 last:pr-6";
const bodyCell = "py-[18px] first:pl-6 last:pr-6";

export function AdminCustomersPage() {
  const [query, setQuery] = useState("");

  const term = normalizeSearch(query.trim());
  const digits = onlyDigits(query);
  const visibleCustomers = term
    ? adminCustomers.filter(
        (customer) =>
          normalizeSearch(customer.name).includes(term) ||
          customer.email.toLowerCase().includes(term) ||
          (digits.length > 0 &&
            (customer.phone.includes(digits) ||
              String(customer.id).includes(digits))),
      )
    : adminCustomers;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-h2 text-fg">Clientes</h1>
          <p className="font-ui text-caption text-muted">
            {adminCustomers.length} clientes · Dados ilustrativos
          </p>
        </div>
        <SearchInput
          placeholder="Buscar por nome, telefone ou email"
          aria-label="Buscar por nome, telefone ou email"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </header>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full min-w-200 border-collapse">
          <thead className="border-b border-border bg-white/2">
            <tr>
              <th scope="col" className={`${headCell} w-30`}>
                ID
              </th>
              <th scope="col" className={headCell}>
                Nome
              </th>
              <th scope="col" className={`${headCell} w-60`}>
                Telefone
              </th>
              <th scope="col" className={`${headCell} w-[384px]`}>
                Email
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleCustomers.map((customer) => (
              <tr
                key={customer.id}
                className="border-b border-border last:border-b-0"
              >
                <td
                  className={`${bodyCell} font-display text-sm font-semibold text-fg`}
                >
                  #{customer.id}
                </td>
                <td className={bodyCell}>
                  <Avatar.Group>
                    <Avatar.Root>
                      <Avatar.Initials>
                        {getInitials(customer.name)}
                      </Avatar.Initials>
                    </Avatar.Root>
                    <Avatar.Name>{customer.name}</Avatar.Name>
                  </Avatar.Group>
                </td>
                <td
                  className={`${bodyCell} font-sans text-sm font-medium text-text-secondary`}
                >
                  <a
                    href={`tel:+55${customer.phone}`}
                    className="hover:text-fg"
                  >
                    {formatPhone(customer.phone)}
                  </a>
                </td>
                <td
                  className={`${bodyCell} font-sans text-sm font-medium text-text-secondary`}
                >
                  <a
                    href={`mailto:${customer.email}`}
                    className="hover:text-fg"
                  >
                    {customer.email}
                  </a>
                </td>
              </tr>
            ))}
            {visibleCustomers.length === 0 && (
              <tr>
                <td
                  colSpan={4}
                  className="px-6 py-10 text-center font-sans text-sm text-muted"
                >
                  Nenhum cliente encontrado para “{query}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <p className="font-ui text-caption text-muted">
        Mostrando {visibleCustomers.length === 0 ? 0 : 1}–
        {visibleCustomers.length} de {adminCustomers.length} clientes
      </p>
    </>
  );
}
