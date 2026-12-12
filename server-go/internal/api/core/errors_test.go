package core

import (
	"errors"
	"fmt"
	"testing"
)

var errEmptyCart = NewError(KindValidation, "empty_cart", "O carrinho está vazio")

type cartLineNotFoundError struct {
	*BaseError
	ProductID string
}

func newCartLineNotFound(productID string) cartLineNotFoundError {
	return cartLineNotFoundError{
		BaseError: NewError(KindNotFound, "cart_line_not_found", "Produto não está no carrinho: "+productID),
		ProductID: productID,
	}
}

func TestError_IsComparaPeloCode(t *testing.T) {
	wrapped := fmt.Errorf("place order: %w", errEmptyCart.WithMessage("outra mensagem"))

	if !errors.Is(wrapped, errEmptyCart) {
		t.Error("errors.Is deveria achar o erro pelo code")
	}
	if errors.Is(wrapped, NewError(KindValidation, "outro_code", "x")) {
		t.Error("errors.Is não deveria bater com outro code")
	}
}

func TestError_WithCauseMantemACausaNaCadeia(t *testing.T) {
	cause := errors.New("falha técnica")
	err := errEmptyCart.WithCause(cause)

	if !errors.Is(err, cause) || !errors.Is(err, errEmptyCart) {
		t.Error("a cadeia deveria ter o erro de domínio e a causa")
	}
	if errEmptyCart.Unwrap() != nil {
		t.Error("WithCause não deveria alterar o sentinela")
	}
}

func TestKindOf_ErroEmbutidoComDados(t *testing.T) {
	err := fmt.Errorf("remove line: %w", newCartLineNotFound("p-1"))

	kind, ok := KindOf(err)
	if !ok || kind != KindNotFound {
		t.Errorf("KindOf = %q, %v; quer not_found, true", kind, ok)
	}

	var target cartLineNotFoundError
	if !errors.As(err, &target) || target.ProductID != "p-1" {
		t.Error("errors.As deveria recuperar o erro concreto com os dados")
	}
}

func TestKindOf_ErroTecnico(t *testing.T) {
	if _, ok := KindOf(errors.New("conexão recusada")); ok {
		t.Error("erro técnico não tem kind")
	}
}
