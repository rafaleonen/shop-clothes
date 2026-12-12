package user

import (
	"github.com/rafaleonen/shop-clothes/server-go/internal/api/domain/shared"
)

type Name struct {
	value string
}

func NewName(raw string) (Name, error) {
	value, err := shared.ParseNonEmptyText("UserName", raw)

	if err != nil {
		return Name{}, err
	}

	return Name{value: value}, nil
}

func RestoreName(name string) Name {
	return Name{value: name}
}

func (n *Name) String() string {
	return n.value
}
