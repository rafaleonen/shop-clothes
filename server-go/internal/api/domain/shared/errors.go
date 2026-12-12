// Package shared guarda o que mais de um agregado do domínio usa (erros e
// regras de valor comuns). Não conhece nenhum agregado: category, product etc.
// importam shared, nunca o contrário.
package shared

import (
	"fmt"

	"github.com/rafaleonen/shop-clothes/server-go/internal/api/core"
)

// ErrInvalidValue é o sentinela de todo valor inválido: errors.Is(err, shared.ErrInvalidValue).
var ErrInvalidValue = core.NewError(core.KindValidation, "invalid_value", "valor inválido")

// InvalidValueError diz qual campo falhou, para a resposta 422 apontar o campo certo.
type InvalidValueError struct {
	*core.BaseError
	Field string
}

func NewInvalidValueError(field, reason string) *InvalidValueError {
	return &InvalidValueError{
		BaseError: ErrInvalidValue.WithMessage(fmt.Sprintf("%s inválido: %s", field, reason)),
		Field:     field,
	}
}
