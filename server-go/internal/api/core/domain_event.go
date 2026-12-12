package core

import (
	"time"
	"uuid"
)

// DomainEvent é um fato que aconteceu no domínio. Nome sempre no passado
// (OrderPaid) e imutável: só leitura por métodos, sem setters.
type DomainEvent interface {
	// EventID é o ID único do evento. Vira o messageId no RabbitMQ e a chave da inbox.
	EventID() string
	// Name é o nome estável do evento, usado como routing key e no outbox (ex.: "order.paid").
	Name() string
	// AggregateID é o ID do agregado que gerou o evento.
	AggregateID() string
	OccurredAt() time.Time
	// Payload são os dados do evento, só valores serializáveis em JSON:
	// vai como jsonb para o outbox e como corpo da mensagem.
	Payload() any
}

// BaseEvent é embutido nos eventos concretos e preenche EventID, AggregateID e
// OccurredAt. Cada evento implementa Name e Payload:
//
//	type OrderPaid struct {
//		core.BaseEvent
//		payload OrderPaidPayload
//	}
//
//	func (OrderPaid) Name() string   { return "order.paid" }
//	func (e OrderPaid) Payload() any { return e.payload }
//
// O occurredAt vem de fora (o mesmo now que o método do agregado recebeu),
// nunca time.Now() aqui dentro: assim a data do evento é a mesma gravada no
// agregado e os testes ficam determinísticos.
//
// O Name é escrito à mão em cada evento, e não derivado do nome do tipo
// (reflect), porque vai para o banco e para a fila: precisa ser estável
// mesmo se o tipo for renomeado.
type BaseEvent struct {
	eventID     string
	aggregateID string
	occurredAt  time.Time
}

// NewBaseEvent gera um EventID novo (UUID v4, como o randomUUID do Node).
func NewBaseEvent(aggregateID string, occurredAt time.Time) BaseEvent {
	return BaseEvent{
		eventID:     uuid.NewV4().String(),
		aggregateID: aggregateID,
		occurredAt:  occurredAt,
	}
}

func (e BaseEvent) EventID() string       { return e.eventID }
func (e BaseEvent) AggregateID() string   { return e.aggregateID }
func (e BaseEvent) OccurredAt() time.Time { return e.occurredAt }
