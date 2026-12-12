package core

// Paginação por cursor (keyset): a próxima página começa logo depois da chave de
// ordenação do último item da anterior (WHERE (nome, id) > (:nome, :id)), em vez de
// pular N linhas. O custo não cresce com a profundidade e uma escrita entre duas
// páginas não repete nem pula itens (o OFFSET repetiria). Em troca, não há
// "ir para a página 7" nem total.
//
// O cursor aqui é a chave tipada de cada listagem (ex.: ProductCursor{Name, ID});
// transformá-la em texto opaco para o cliente é papel do HTTP.

const (
	DefaultPageSize = 10
	MaxPageSize     = 100
)

// CursorPageRequest é a página pedida. Quem cria valida (o handler HTTP):
// PageSize entre 1 e MaxPageSize. O repositório confia nisso.
type CursorPageRequest[C any] struct {
	// After é a chave do último item da página anterior; nil = primeira página.
	After    *C
	PageSize int
}

type CursorPage[T, C any] struct {
	Items []T
	// NextCursor é a chave do último item, para pedir a próxima página; nil = esta é a última.
	NextCursor *C
}

// CursorPageOf monta a página a partir de até pageSize+1 itens já ordenados: o
// item a mais só existe se houver próxima página (e não é devolvido). Assim não é
// preciso um COUNT.
func CursorPageOf[T, C any](fetched []T, pageSize int, keyOf func(T) C) CursorPage[T, C] {
	n := min(len(fetched), pageSize)
	// Capacidade limitada a n: um append em Items não sobrescreve o item a mais.
	items := fetched[:n:n]
	if items == nil {
		items = []T{}
	}

	page := CursorPage[T, C]{Items: items}
	if len(fetched) > pageSize && n > 0 {
		next := keyOf(items[n-1])
		page.NextCursor = &next
	}
	return page
}

// MapCursorPage converte os itens mantendo o cursor (ex.: entidade → DTO no handler).
func MapCursorPage[T, U, C any](page CursorPage[T, C], fn func(T) U) CursorPage[U, C] {
	items := make([]U, len(page.Items))
	for i, item := range page.Items {
		items[i] = fn(item)
	}
	return CursorPage[U, C]{Items: items, NextCursor: page.NextCursor}
}

// PaginateAfter pagina em memória uma lista já filtrada e ordenada (repositórios em
// memória, testes). compare é a mesma ordenação da lista aplicada às chaves
// (negativo, zero ou positivo, como cmp.Compare): entram os itens depois de After.
func PaginateAfter[T, C any](
	sorted []T,
	req CursorPageRequest[C],
	keyOf func(T) C,
	compare func(a, b C) int,
) CursorPage[T, C] {
	rest := sorted
	if req.After != nil {
		rest = make([]T, 0, len(sorted))
		for _, item := range sorted {
			if compare(keyOf(item), *req.After) > 0 {
				rest = append(rest, item)
			}
		}
	}
	return CursorPageOf(rest[:min(len(rest), req.PageSize+1)], req.PageSize, keyOf)
}
