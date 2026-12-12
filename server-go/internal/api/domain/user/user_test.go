package user

import (
	"testing"
	"time"
)

// Datas fixas: a entidade nunca chama time.Now(), então os testes são determinísticos.
var (
	now   = time.Date(2026, 1, 1, 10, 0, 0, 0, time.UTC)
	later = time.Date(2026, 2, 1, 10, 0, 0, 0, time.UTC)
)

func phonePtr(p Phone) *Phone { return &p }

func mustName(t *testing.T, raw string) Name {
	t.Helper()
	name, err := NewName(raw)
	if err != nil {
		t.Fatal(err)
	}
	return name
}

func mustEmail(t *testing.T, raw string) Email {
	t.Helper()
	email, err := NewEmail(raw)
	if err != nil {
		t.Fatal(err)
	}
	return email
}

func mustPhone(t *testing.T, raw string) Phone {
	t.Helper()
	phone, err := NewPhone(raw)
	if err != nil {
		t.Fatal(err)
	}
	return phone
}

func createProps(t *testing.T) CreateProps {
	t.Helper()
	return CreateProps{
		Name:         mustName(t, "John Doe"),
		Email:        mustEmail(t, "johndoe@example.com"),
		Phone:        phonePtr(mustPhone(t, "11987654321")),
		PasswordHash: "hash",
		Now:          now,
	}
}

func makeUser(t *testing.T, id string) *User {
	t.Helper()
	return New(id, createProps(t))
}

func TestNew_CreatesWithGivenValuesAndSameDates(t *testing.T) {
	p := createProps(t)
	u := New("user-1", p)

	if u.ID() != "user-1" || u.Name() != p.Name || u.Email() != p.Email || u.PasswordHash() != "hash" {
		t.Errorf("unexpected user: %s %v %v %s", u.ID(), u.Name(), u.Email(), u.PasswordHash())
	}
	if !u.CreateAt().Equal(now) || !u.UpdatedAt().Equal(now) {
		t.Errorf("createdAt/updatedAt = %v/%v, want both %v", u.CreateAt(), u.UpdatedAt(), now)
	}
	if phone := u.Phone(); phone == nil || *phone != *p.Phone {
		t.Errorf("Phone = %v, want %v", phone, p.Phone)
	}
}

func TestNew_DefaultsToCustomerWhenRoleIsEmpty(t *testing.T) {
	if role := makeUser(t, "user-1").Role(); role != RoleCustomer {
		t.Errorf("Role = %s, want %s", role, RoleCustomer)
	}
}

func TestNew_KeepsGivenRole(t *testing.T) {
	p := createProps(t)
	p.Role = RoleAdmin

	if role := New("user-1", p).Role(); role != RoleAdmin {
		t.Errorf("Role = %s, want %s", role, RoleAdmin)
	}
}

func TestNew_WithoutPhone(t *testing.T) {
	p := createProps(t)
	p.Phone = nil

	if phone := New("user-1", p).Phone(); phone != nil {
		t.Errorf("Phone = %v, want nil", phone)
	}
}

func TestRestore_KeepsDatesFromDatabase(t *testing.T) {
	u := Restore("user-1", Props{
		Name:         mustName(t, "John Doe"),
		Email:        mustEmail(t, "johndoe@example.com"),
		Role:         RoleAdmin,
		PasswordHash: "hash",
		CreateAt:     now,
		UpdatedAt:    later,
	})

	if !u.CreateAt().Equal(now) || !u.UpdatedAt().Equal(later) {
		t.Errorf("createdAt/updatedAt = %v/%v, want %v/%v", u.CreateAt(), u.UpdatedAt(), now, later)
	}
	if u.Role() != RoleAdmin {
		t.Errorf("Role = %s, want %s", u.Role(), RoleAdmin)
	}
}

func TestIsAdmin(t *testing.T) {
	if makeUser(t, "user-1").IsAdmin() {
		t.Error("a CUSTOMER should not be admin")
	}

	p := createProps(t)
	p.Role = RoleAdmin
	if !New("user-1", p).IsAdmin() {
		t.Error("an ADMIN should be admin")
	}
}

func TestPhone_DoesNotExposeInternalState(t *testing.T) {
	original := mustPhone(t, "11987654321")
	given := phonePtr(original)
	u := New("user-1", CreateProps{Phone: given, Now: now})

	*given = RestorePhone("00000000000")
	*u.Phone() = RestorePhone("00000000000")

	if *u.Phone() != original {
		t.Errorf("Phone = %v, want %v", *u.Phone(), original)
	}
}

// Cada mudança troca o valor e atualiza updatedAt, sem mexer em createdAt.
func TestChanges(t *testing.T) {
	cases := []struct {
		name   string
		change func(t *testing.T, u *User)
		check  func(t *testing.T, u *User)
	}{
		{
			name:   "ChangeName",
			change: func(t *testing.T, u *User) { u.ChangeName(mustName(t, "Jane Doe"), later) },
			check: func(t *testing.T, u *User) {
				if u.Name() != mustName(t, "Jane Doe") {
					t.Errorf("Name = %v", u.Name())
				}
			},
		},
		{
			name:   "ChangeEmail",
			change: func(t *testing.T, u *User) { u.ChangeEmail(mustEmail(t, "jane@example.com"), later) },
			check: func(t *testing.T, u *User) {
				if u.Email() != mustEmail(t, "jane@example.com") {
					t.Errorf("Email = %v", u.Email())
				}
			},
		},
		{
			name:   "ChangePhone",
			change: func(t *testing.T, u *User) { u.ChangePhone(phonePtr(mustPhone(t, "21912345678")), later) },
			check: func(t *testing.T, u *User) {
				if p := u.Phone(); p == nil || *p != mustPhone(t, "21912345678") {
					t.Errorf("Phone = %v", p)
				}
			},
		},
		{
			name:   "ChangePhone(nil) removes the phone",
			change: func(t *testing.T, u *User) { u.ChangePhone(nil, later) },
			check: func(t *testing.T, u *User) {
				if p := u.Phone(); p != nil {
					t.Errorf("Phone = %v, want nil", p)
				}
			},
		},
		{
			name:   "ChangePassword",
			change: func(t *testing.T, u *User) { u.ChangePassword("new-hash", later) },
			check: func(t *testing.T, u *User) {
				if u.PasswordHash() != "new-hash" {
					t.Errorf("PasswordHash = %s", u.PasswordHash())
				}
			},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			u := makeUser(t, "user-1")

			tc.change(t, u)

			tc.check(t, u)
			if !u.UpdatedAt().Equal(later) {
				t.Errorf("UpdatedAt = %v, want %v", u.UpdatedAt(), later)
			}
			if !u.CreateAt().Equal(now) {
				t.Errorf("CreateAt = %v, want %v", u.CreateAt(), now)
			}
		})
	}
}
