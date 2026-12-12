package category

import (
	"fmt"

	"github.com/rafaleonen/shop-clothes/server-go/internal/api/core"
)

// Sentinelas: o caso de uso devolve uma cópia com a mensagem detalhada
// (WithMessage) e quem trata compara com errors.Is(err, category.ErrNotFound).
var (
	ErrNotFound         = core.NewError(core.KindNotFound, "category_not_found", "categoria não encontrada")
	ErrInvalidParent    = core.NewError(core.KindValidation, "invalid_category_parent", "pai inválido para a categoria")
	ErrSlugAlreadyInUse = core.NewError(core.KindConflict, "slug_already_in_use", "slug já está em uso")
	ErrInUse            = core.NewError(core.KindConflict, "category_in_use", "categoria em uso")
)

func NotFoundError(categoryID string) error {
	return ErrNotFound.WithMessage("Categoria não encontrada: " + categoryID)
}

func InvalidParentError(categoryID, parentID string) error {
	return ErrInvalidParent.WithMessage(fmt.Sprintf(
		"A categoria %s não pode ficar dentro de %s: isso criaria um ciclo", categoryID, parentID))
}

func SlugAlreadyInUseError(slug Slug) error {
	return ErrSlugAlreadyInUse.WithMessage("Slug já está em uso: " + slug.String())
}

// InUseReason diz o que impede apagar a categoria (FKs com ON DELETE RESTRICT).
type InUseReason string

const (
	InUseByChildren InUseReason = "children"
	InUseByProducts InUseReason = "products"
)

// InUseError carrega o motivo, como o CategoryInUseError do Node: o handler pode
// ler com errors.As, e errors.Is(err, ErrInUse) continua valendo.
type InUseError struct {
	*core.BaseError
	Reason InUseReason
}

func NewInUseError(categoryID string, reason InUseReason) *InUseError {
	message := fmt.Sprintf("A categoria %s tem produtos: mova os produtos antes", categoryID)
	if reason == InUseByChildren {
		message = fmt.Sprintf("A categoria %s tem subcategorias: mova ou apague as filhas antes", categoryID)
	}
	return &InUseError{BaseError: ErrInUse.WithMessage(message), Reason: reason}
}
