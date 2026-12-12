package user

import "github.com/rafaleonen/shop-clothes/server-go/internal/api/domain/shared"

type Role string

const (
	RoleCustomer Role = "CUSTOMER"
	RoleAdmin    Role = "ADMIN"
)

func ParseRole(raw string) (Role, error) {
	switch r := Role(raw); r {
	case RoleCustomer, RoleAdmin:
		return r, nil
	}

	return "", shared.NewInvalidValueError("role", "use CUSTOMER or ADMIN")
}

func (r Role) IsAdmin() bool {
	return r == RoleAdmin
}
