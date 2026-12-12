package user

import (
	"time"

	"github.com/rafaleonen/shop-clothes/server-go/internal/api/core"
)

type Props struct {
	Name         Name
	Email        Email
	Phone        *Phone
	Role         Role
	PasswordHash string
	CreateAt     time.Time
	UpdatedAt    time.Time
}

type CreateProps struct {
	Name         Name
	Email        Email
	Phone        *Phone
	Role         Role
	PasswordHash string
	Now          time.Time
}

type User struct {
	*core.AggregateRoot

	id           string
	name         Name
	email        Email
	phone        *Phone
	role         Role
	passwordHash string
	createAt     time.Time
	updatedAt    time.Time
}

func New(id string, p CreateProps) *User {
	role := p.Role

	if role == "" {
		role = RoleCustomer
	}

	return &User{
		id:           id,
		name:         p.Name,
		email:        p.Email,
		role:         role,
		passwordHash: p.PasswordHash,
		phone:        core.ClonePtr(p.Phone),
		createAt:     p.Now,
		updatedAt:    p.Now,
	}
}

func Restore(id string, p Props) *User {
	return &User{
		id:           id,
		name:         p.Name,
		email:        p.Email,
		role:         p.Role,
		passwordHash: p.PasswordHash,
		phone:        core.ClonePtr(p.Phone),
		createAt:     p.CreateAt,
		updatedAt:    p.UpdatedAt,
	}
}

func (u *User) ID() string {
	return u.id
}

func (u *User) Name() Name {
	return u.name
}

func (u *User) Email() Email {
	return u.email
}

func (u *User) Role() Role {
	return u.role
}

func (u *User) IsAdmin() bool {
	return u.IsAdmin()
}

func (u *User) Phone() *Phone {
	return core.ClonePtr(u.phone)
}

func (u *User) PasswordHash() string {
	return u.passwordHash
}

func (u *User) CreateAt() time.Time {
	return u.createAt
}

func (u *User) UpdatedAt() time.Time {
	return u.updatedAt
}

func (u *User) ChangeEmail(newEmail Email, now time.Time) {
	u.email = newEmail
	u.touch(now)
}

func (u *User) ChangeName(newName Name, now time.Time) {
	u.name = newName
	u.touch(now)
}

func (u *User) ChangePhone(p *Phone, now time.Time) {
	u.phone = core.ClonePtr(p)
	u.touch(now)
}

func (u *User) ChangePassword(newPasswordHash string, now time.Time) {
	u.passwordHash = newPasswordHash
	u.touch(now)
}

func (u *User) touch(now time.Time) {
	u.updatedAt = now
}
