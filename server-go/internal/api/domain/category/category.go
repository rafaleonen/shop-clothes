// Package category é o agregado Category: uma árvore de categorias (parentID
// nil = raiz). Um produto aponta para a categoria só pelo id (product guarda
// categoryID string), nunca pela struct: agregados se referenciam por identidade,
// e cada um é carregado e gravado pelo próprio repositório.
package category

import "github.com/rafaleonen/shop-clothes/server-go/internal/api/core"

// Props são os dados para criar ou reconstruir uma categoria. Os VOs já chegam
// válidos (quem chamou passou por NewName e NewSlug).
type Props struct {
	Name Name
	// Slug é único: quem garante é o caso de uso + o índice unique no banco.
	Slug Slug
	// ParentID nil = categoria raiz.
	ParentID *string
}

// Category é o aggregate root. Os campos são não exportados: de fora, só se lê
// pelos getters e só se altera pelos métodos de negócio (Rename, ChangeSlug,
// MoveTo), que é onde as invariantes ficam.
type Category struct {
	core.AggregateRoot

	id       string
	name     Name
	slug     Slug
	parentID *string
}

// New cria uma categoria nova. Não falha: nome e slug já chegam válidos e, como o
// id é novo, não pode ser igual ao parentID. Quem gera o id é o caso de uso
// (porta IDGenerator), para o domínio não depender de aleatoriedade.
func New(id string, props Props) *Category {
	return build(id, props)
}

// Restore reconstrói a partir do banco (usado pelo mapper do repositório), sem validar.
func Restore(id string, props Props) *Category {
	return build(id, props)
}

func build(id string, props Props) *Category {
	return &Category{
		id:       id,
		name:     props.Name,
		slug:     props.Slug,
		parentID: core.ClonePtr(props.ParentID),
	}
}

func (c *Category) ID() string { return c.id }
func (c *Category) Name() Name { return c.name }
func (c *Category) Slug() Slug { return c.slug }

// ParentID devolve uma cópia: alterar o ponteiro devolvido não muda a categoria.
func (c *Category) ParentID() *string { return core.ClonePtr(c.parentID) }

func (c *Category) IsRoot() bool { return c.parentID == nil }

func (c *Category) Rename(name Name) { c.name = name }

func (c *Category) ChangeSlug(slug Slug) { c.slug = slug }

// MoveTo coloca a categoria dentro de outra (ou na raiz, com nil).
// Aqui só dá para barrar a categoria virar pai de si mesma. Ciclos mais longos
// (A → B → A) dependem da árvore inteira: isso é papel de um domain service
// (CategoryHierarchyService no Node), que consulta as outras categorias.
func (c *Category) MoveTo(parentID *string) error {
	if parentID != nil && *parentID == c.id {
		return InvalidParentError(c.id, *parentID)
	}
	c.parentID = core.ClonePtr(parentID)
	return nil
}
