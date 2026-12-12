package core

import (
	"testing"
	"time"
)

type somethingHappened struct{ BaseEvent }

func (somethingHappened) Name() string { return "something.happened" }
func (somethingHappened) Payload() any { return map[string]any{} }

type fakeAggregate struct {
	AggregateRoot
	id string
}

func (a *fakeAggregate) doSomething(now time.Time) {
	a.AddEvent(somethingHappened{NewBaseEvent(a.id, now)})
}

func TestAggregateRoot_PullEventsDevolveELimpa(t *testing.T) {
	now := time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)
	agg := &fakeAggregate{id: "agg-1"}

	agg.doSomething(now)
	agg.doSomething(now)

	events := agg.PullEvents()
	if len(events) != 2 {
		t.Fatalf("len(events) = %d, quer 2", len(events))
	}
	if got := agg.PullEvents(); len(got) != 0 {
		t.Errorf("segundo PullEvents devolveu %d eventos, quer 0", len(got))
	}

	e := events[0]
	if e.Name() != "something.happened" || e.AggregateID() != "agg-1" || !e.OccurredAt().Equal(now) {
		t.Errorf("evento inesperado: %s %s %v", e.Name(), e.AggregateID(), e.OccurredAt())
	}
	if e.EventID() == "" || e.EventID() == events[1].EventID() {
		t.Errorf("EventID deveria ser único: %q, %q", e.EventID(), events[1].EventID())
	}
}

func TestAggregateRoot_DomainEventsNaoRemoveNemExpoeALista(t *testing.T) {
	agg := &fakeAggregate{id: "agg-1"}
	agg.doSomething(time.Now())

	snapshot := agg.DomainEvents()
	snapshot[0] = nil

	if got := agg.PullEvents(); len(got) != 1 || got[0] == nil {
		t.Errorf("DomainEvents alterou a lista interna: %v", got)
	}
}
