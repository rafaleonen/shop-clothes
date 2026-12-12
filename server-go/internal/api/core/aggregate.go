package core

import "slices"

// AggregateRoot é embutido na entidade que é a porta de entrada do agregado
// e guarda os eventos que acontecem dentro dele.
//
// Fluxo:
//  1. um método de negócio chama a.AddEvent(...)
//  2. o caso de uso grava o agregado
//  3. o caso de uso chama PullEvents() e grava os eventos no outbox, na mesma transação
//
// Uso:
//
//	type Order struct {
//		core.AggregateRoot
//		id     string
//		status Status
//	}
//
// Go não tem "protected": como o domínio fica em outros pacotes, AddEvent precisa
// ser exportado. Por convenção, só os métodos do próprio agregado chamam AddEvent.
// O valor zero já serve (lista vazia), então não precisa de construtor.
type AggregateRoot struct {
	events []DomainEvent
}

// AddEvent registra um fato que aconteceu no agregado.
func (a *AggregateRoot) AddEvent(event DomainEvent) {
	a.events = append(a.events, event)
}

// DomainEvents devolve uma cópia dos eventos pendentes, sem remover (útil em testes).
func (a *AggregateRoot) DomainEvents() []DomainEvent {
	return slices.Clone(a.events)
}

// PullEvents devolve os eventos pendentes e limpa a lista, para não publicar duas vezes.
func (a *AggregateRoot) PullEvents() []DomainEvent {
	events := a.events
	a.events = nil
	return events
}
