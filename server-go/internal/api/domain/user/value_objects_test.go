package user

import (
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/rafaleonen/shop-clothes/server-go/internal/api/domain/shared"
)

func assertInvalidValue(t *testing.T, err error, field string) {
	t.Helper()
	var invalid *shared.InvalidValueError
	if !errors.As(err, &invalid) || invalid.Field != field {
		t.Errorf("err = %v, want InvalidValueError for field %s", err, field)
	}
}

func TestNewName(t *testing.T) {
	name, err := NewName("  John Doe ")
	if err != nil || name.String() != "John Doe" {
		t.Errorf("NewName = %q, %v", name.String(), err)
	}

	for _, raw := range []string{"", "   "} {
		_, err := NewName(raw)
		assertInvalidValue(t, err, "UserName")
	}
}

func TestNewEmail_Accepts(t *testing.T) {
	for _, raw := range []string{"ana@mail.com", "ana.silva+loja@mail.com.br"} {
		email, err := NewEmail(raw)
		if err != nil || email.String() != raw {
			t.Errorf("NewEmail(%q) = %q, %v", raw, email.String(), err)
		}
	}
}

func TestNewEmail_Normalizes(t *testing.T) {
	email, err := NewEmail("  Ana@Mail.COM ")
	if err != nil || email.String() != "ana@mail.com" {
		t.Errorf("NewEmail = %q, %v", email.String(), err)
	}

	same, _ := NewEmail("ana@mail.com")
	if email != same {
		t.Error("normalized emails should be equal (==)")
	}
}

func TestNewEmail_Rejects(t *testing.T) {
	cases := map[string]string{
		"empty":          "",
		"only spaces":    "   ",
		"no at sign":     "ana",
		"no dot":         "ana@mail",
		"short tld":      "ana@mail.c",
		"inner space":    "ana @mail.com",
		"double at sign": "ana@@mail.com",
		"too long":       strings.Repeat("a", 247) + "@mail.com", // 256 caracteres
	}
	for name, raw := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := NewEmail(raw)
			assertInvalidValue(t, err, "email")
		})
	}
}

func TestNewPhone_Accepts(t *testing.T) {
	for _, raw := range []string{"1133334444", "11987654321", "5511987654321"} {
		phone, err := NewPhone(raw)
		if err != nil || phone.String() != raw {
			t.Errorf("NewPhone(%q) = %q, %v", raw, phone.String(), err)
		}
	}
}

// O Node guarda só os dígitos: "(11) 98765-4321" vira "11987654321".
func TestNewPhone_KeepsOnlyDigits(t *testing.T) {
	phone, err := NewPhone("(11) 98765-4321")
	if err != nil || phone.String() != "11987654321" {
		t.Errorf("NewPhone = %q, %v; want 11987654321", phone.String(), err)
	}
}

func TestNewPhone_Rejects(t *testing.T) {
	cases := map[string]string{
		"empty":     "",
		"too short": "119876543",
		"too long":  "55119876543210",
		"letters":   "11abcdefghi",
	}
	for name, raw := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := NewPhone(raw)
			assertInvalidValue(t, err, "phone")
		})
	}
}

func TestParseRole(t *testing.T) {
	for _, raw := range []string{"CUSTOMER", "ADMIN"} {
		role, err := ParseRole(raw)
		if err != nil || string(role) != raw {
			t.Errorf("ParseRole(%q) = %q, %v", raw, role, err)
		}
	}

	for _, raw := range []string{"", "admin", "SELLER"} {
		_, err := ParseRole(raw)
		assertInvalidValue(t, err, "role")
	}
}

func TestRole_IsAdmin(t *testing.T) {
	if !RoleAdmin.IsAdmin() || RoleCustomer.IsAdmin() {
		t.Error("only RoleAdmin should be admin")
	}
}

// O fmt (e o slog) só usam String() se o próprio valor implementar fmt.Stringer.
// Com receiver ponteiro (*Email), um Email passado por valor imprime {valor}.
func TestValueObjects_AreStringersByValue(t *testing.T) {
	cases := map[string]fmt.Stringer{}
	if s, ok := any(RestoreName("John Doe")).(fmt.Stringer); ok {
		cases["Name"] = s
	}
	if s, ok := any(RestoreEmail("ana@mail.com")).(fmt.Stringer); ok {
		cases["Email"] = s
	}
	if s, ok := any(RestorePhone("11987654321")).(fmt.Stringer); ok {
		cases["Phone"] = s
	}

	for _, name := range []string{"Name", "Email", "Phone"} {
		if _, ok := cases[name]; !ok {
			t.Errorf("%s does not implement fmt.Stringer by value: use a value receiver in String()", name)
		}
	}
}
