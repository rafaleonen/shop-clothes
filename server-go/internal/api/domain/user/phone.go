package user

import (
	"regexp"

	"github.com/rafaleonen/shop-clothes/server-go/internal/api/domain/shared"
)

type Phone struct {
	value string
}

var phonePattern = regexp.MustCompile(`/^\d{10,13}$/`)

func NewPhone(raw string) (Phone, error) {
	if !phonePattern.MatchString(raw) {
		return Phone{}, shared.NewInvalidValueError("phone", "Invalid phone.")
	}

	return Phone{value: raw}, nil
}

func RestorePhone(phone string) Phone {
	return Phone{value: phone}
}

func (p *Phone) String() string {
	return p.value
}
