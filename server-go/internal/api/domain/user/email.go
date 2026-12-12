package user

import (
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/rafaleonen/shop-clothes/server-go/internal/api/domain/shared"
)

type Email struct {
	value string
}

const emailMaxLength = 255

var emailPattern = regexp.MustCompile(`^[^\s@]+@[^\s@]+\.[^\s@]{2,}$`)

func NewEmail(raw string) (Email, error) {
	email := strings.ToLower(strings.TrimSpace(raw))

	if email == "" {
		return Email{}, shared.NewInvalidValueError("email", "Email is mandatory.")
	}

	if utf8.RuneCountInString(email) > emailMaxLength {
		return Email{}, shared.NewInvalidValueError("email", "Email is too long.")
	}

	if !emailPattern.MatchString(email) {
		return Email{}, shared.NewInvalidValueError("email", "Invalid email.")
	}

	return Email{value: email}, nil
}

func RestoreEmail(email string) Email {
	return Email{value: email}
}

func (e *Email) String() string { return e.value }
