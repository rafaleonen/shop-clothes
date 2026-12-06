import { useHref, useLinkClickHandler, useMatch, useResolvedPath, type To } from 'react-router'

/**
 * Liga um `<a>` estilizado de `shared/ui` (NavLink, SidebarItem…) ao React Router,
 * mantendo os componentes compartilhados independentes do roteador.
 */
export function useRouterLink(to: To, { end = true }: { end?: boolean } = {}) {
  const href = useHref(to)
  const onClick = useLinkClickHandler(to)
  const { pathname } = useResolvedPath(to)
  const active = useMatch({ path: pathname, end }) !== null

  return { href, onClick, active }
}
