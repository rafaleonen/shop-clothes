package core

import "errors"

// ErrorKind classifica o erro de domínio. A camada HTTP escolhe o status pelo
// Kind (validation → 422, not_found → 404, conflict → 409...), sem conhecer
// cada erro.
type ErrorKind string

const (
	KindValidation   ErrorKind = "validation"
	KindNotFound     ErrorKind = "not_found"
	KindConflict     ErrorKind = "conflict"
	KindInvariant    ErrorKind = "invariant"
	KindUnauthorized ErrorKind = "unauthorized"
)

// DomainError é o contrato de todo erro de domínio. Em Go não há Either: os
// métodos devolvem (T, error) e a presentation encontra o DomainError na
// cadeia com errors.As (ver KindOf).
type DomainError interface {
	error
	// Code é estável e vai no corpo da resposta (ex.: "order_not_found").
	Code() string
	Kind() ErrorKind
}

// BaseError implementa DomainError. Serve de duas formas:
//
// Sentinela, para erros sem dados extras:
//
//	var ErrEmptyCart = core.NewError(core.KindValidation, "empty_cart", "O carrinho está vazio")
//
// Embutido, quando o erro carrega dados (como as subclasses no Node):
//
//	type CartLineNotFoundError struct {
//		*core.BaseError
//		ProductID string
//	}
//
// Nos dois casos, errors.Is(err, ErrX) compara pelo Code (ver Is), então uma
// cópia com outra mensagem ou com causa (WithCause) continua batendo.
type BaseError struct {
	kind    ErrorKind
	code    string
	message string
	cause   error
}

func NewError(kind ErrorKind, code, message string) *BaseError {
	return &BaseError{kind: kind, code: code, message: message}
}

func (e *BaseError) Error() string   { return e.message }
func (e *BaseError) Code() string    { return e.code }
func (e *BaseError) Kind() ErrorKind { return e.kind }
func (e *BaseError) Unwrap() error   { return e.cause }

// Is faz errors.Is comparar pelo Code, e não pelo ponteiro.
func (e *BaseError) Is(target error) bool {
	var t *BaseError
	if !errors.As(target, &t) {
		return false
	}
	return t.code == e.code
}

// WithMessage devolve uma cópia com outra mensagem (ex.: com o id que faltou).
func (e *BaseError) WithMessage(message string) *BaseError {
	c := *e
	c.message = message
	return &c
}

// WithCause devolve uma cópia que embrulha a causa (errors.Unwrap chega nela).
func (e *BaseError) WithCause(cause error) *BaseError {
	c := *e
	c.cause = cause
	return &c
}

// AsDomainError procura um DomainError na cadeia de err.
func AsDomainError(err error) (DomainError, bool) {
	var de DomainError
	if errors.As(err, &de) {
		return de, true
	}
	return nil, false
}

// KindOf devolve o Kind do primeiro DomainError da cadeia; ok = false se não houver
// (erro técnico, que vira 500).
func KindOf(err error) (kind ErrorKind, ok bool) {
	if de, found := AsDomainError(err); found {
		return de.Kind(), true
	}
	return "", false
}
