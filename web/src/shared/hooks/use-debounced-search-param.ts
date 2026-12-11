import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";

/**
 * Campo de busca ligado a um parâmetro da URL (`?search=` por padrão). O campo muda na
 * hora; a URL só `delayMs` depois da última tecla, substituindo a entrada do histórico
 * (o "voltar" não passa letra por letra). Vazio tira o parâmetro.
 *
 * Devolve `value`/`setValue` para o input e `search`, o valor já aplicado na URL
 * (aparado), que é o que vai para a API.
 */
export function useDebouncedSearchParam({
  param = "search",
  delayMs = 300,
}: { param?: string; delayMs?: number } = {}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get(param)?.trim() ?? "";
  const [value, setValue] = useState(search);

  useEffect(() => {
    const next = value.trim();
    if (next === search) return;
    const timer = setTimeout(
      () =>
        setSearchParams(
          (current) => {
            const params = new URLSearchParams(current);
            if (next) params.set(param, next);
            else params.delete(param);
            return params;
          },
          { replace: true },
        ),
      delayMs,
    );
    return () => clearTimeout(timer);
  }, [delayMs, param, search, setSearchParams, value]);

  return { value, setValue, search };
}
