import { useUsersPage } from "../requests/users";
import { useCursorPages, useDebouncedSearchParam } from "../shared/hooks";
import { formatPhone } from "../shared/lib/format";
import { getInitials } from "../shared/lib/text";
import { cn } from "../shared/lib/tv";
import { Avatar, Button, Pagination, SearchInput } from "../shared/ui";

const PAGE_SIZE = 10;

const headCell =
  "py-3 text-left font-ui text-label font-semibold text-muted first:pl-6 last:pr-6";
const bodyCell = "py-[18px] first:pl-6 last:pr-6";

/** Clientes cadastrados (`GET /users`, papel CUSTOMER), com busca em `?search=`. */
export function AdminCustomersPage() {
  const { value, setValue, search } = useDebouncedSearchParam();

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-display text-h2 text-fg">Clientes</h1>
          <p className="font-ui text-caption text-muted">
            Clientes cadastrados na loja, em ordem alfabética
          </p>
        </div>
        <SearchInput
          placeholder="Buscar por nome, telefone ou email"
          aria-label="Buscar por nome, telefone ou email"
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </header>

      {/* Busca nova volta para a primeira página. */}
      <CustomersTable key={search} search={search} />
    </>
  );
}

function CustomersTable({ search }: { search: string }) {
  const { cursor, pageNumber, hasPrevious, previous, next } = useCursorPages();

  const page = useUsersPage({
    role: "CUSTOMER",
    pageSize: PAGE_SIZE,
    search: search || undefined,
    cursor,
  });

  if (page.isPending) {
    return (
      <div
        aria-busy
        aria-label="Carregando clientes"
        className="flex flex-col gap-px overflow-hidden rounded-lg border border-border bg-surface"
      >
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className="h-17 animate-pulse bg-white/2" />
        ))}
      </div>
    );
  }

  if (page.isError) {
    return (
      <div className="flex flex-col items-start gap-4 rounded-lg border border-border bg-surface px-6 py-10">
        <p className="font-sans text-sm text-text-secondary">
          Não foi possível carregar os clientes.
        </p>
        <Button variant="secondary" size="sm" onClick={() => page.refetch()}>
          Tentar de novo
        </Button>
      </div>
    );
  }

  const customers = page.data.items;
  const nextCursor = page.isPlaceholderData ? null : page.data.nextCursor;

  return (
    <>
      <div
        aria-busy={page.isPlaceholderData || undefined}
        className={cn(
          "overflow-x-auto rounded-lg border border-border bg-surface transition-opacity",
          page.isPlaceholderData && "opacity-60",
        )}
      >
        <table className="w-full min-w-200 border-collapse">
          <thead className="border-b border-border bg-white/2">
            <tr>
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
            {customers.map((customer) => (
              <tr
                key={customer.id}
                className="border-b border-border last:border-b-0"
              >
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
                  {customer.phone ? (
                    <a
                      href={`tel:+55${customer.phone}`}
                      className="hover:text-fg"
                    >
                      {formatPhone(customer.phone)}
                    </a>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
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
            {customers.length === 0 && (
              <tr>
                <td
                  colSpan={3}
                  className="px-6 py-10 text-center font-sans text-sm text-muted"
                >
                  {search
                    ? `Nenhum cliente encontrado para “${search}”.`
                    : "Nenhum cliente cadastrado."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between gap-4">
        <p className="font-ui text-caption text-muted">
          Página {pageNumber} · {customers.length}{" "}
          {customers.length === 1 ? "cliente" : "clientes"}
        </p>
        <Pagination.Root>
          <Pagination.Previous disabled={!hasPrevious} onClick={previous} />
          <Pagination.Next
            disabled={!nextCursor}
            onClick={() => nextCursor && next(nextCursor)}
          />
        </Pagination.Root>
      </div>
    </>
  );
}
