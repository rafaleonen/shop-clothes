package category

import (
	"errors"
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
	name, err := NewName("  Camisetas ")
	if err != nil || name.String() != "Camisetas" {
		t.Errorf("NewName = %q, %v", name, err)
	}

	for _, raw := range []string{"", "   "} {
		_, err := NewName(raw)
		assertInvalidValue(t, err, "CategoryName")
	}
}

func TestName_EqualityByValue(t *testing.T) {
	a, _ := NewName("Camisetas")
	b, _ := NewName(" Camisetas ")
	if a != b {
		t.Error("two Names with the same value should be equal (==)")
	}
}

func TestNewSlug_Accepts(t *testing.T) {
	for _, raw := range []string{"camisetas", "camisetas-masculinas", "a", "verao-2026", strings.Repeat("a", 100)} {
		slug, err := NewSlug(raw)
		if err != nil || slug.String() != raw {
			t.Errorf("NewSlug(%q) = %q, %v", raw, slug, err)
		}
	}
}

func TestNewSlug_Normalizes(t *testing.T) {
	slug, err := NewSlug("  Camisetas-Basicas ")
	if err != nil || slug.String() != "camisetas-basicas" {
		t.Errorf("NewSlug = %q, %v", slug, err)
	}
}

func TestNewSlug_Rejects(t *testing.T) {
	cases := map[string]string{
		"empty":           "",
		"inner space":     "camisetas basicas",
		"leading hyphen":  "-camisetas",
		"trailing hyphen": "camisetas-",
		"double hyphen":   "camisetas--basicas",
		"accent":          "calçados",
		"underscore":      "camisetas_basicas",
		"too long":        strings.Repeat("a", 101),
	}
	for name, raw := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := NewSlug(raw)
			assertInvalidValue(t, err, "Slug")
		})
	}
}

func TestSlugFromText(t *testing.T) {
	cases := map[string]string{
		"Camisetas":             "camisetas",
		"Camisetas Masculinas":  "camisetas-masculinas",
		"Calçados & Acessórios": "calcados-acessorios",
		"  Verão 2026!! ":       "verao-2026",
		"Moda---Praia":          "moda-praia",
	}
	for text, want := range cases {
		slug, err := SlugFromText(text)
		if err != nil || slug.String() != want {
			t.Errorf("SlugFromText(%q) = %q, %v; want %q", text, slug, err, want)
		}
	}

	_, err := SlugFromText("!!!")
	assertInvalidValue(t, err, "Slug")
}
