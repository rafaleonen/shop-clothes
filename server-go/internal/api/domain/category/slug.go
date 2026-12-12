package category

import (
	"fmt"
	"regexp"
	"strings"

	"github.com/rafaleonen/shop-clothes/server-go/internal/api/domain/shared"
)

// SlugMaxLength é o tamanho máximo do slug.
const SlugMaxLength = 100

var slugPattern = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

// Slug é o identificador legível para URL ("camisetas-masculinas"): letras
// minúsculas, números e hífens simples. Só a categoria usa, então mora no pacote
// category e não em shared.
type Slug struct {
	value string
}

// NewSlug valida um slug já pronto (ex.: vindo da URL ou de um formulário).
// Aceita maiúsculas e espaços nas pontas.
func NewSlug(raw string) (Slug, error) {
	value := strings.ToLower(strings.TrimSpace(raw))

	if len(value) > SlugMaxLength {
		return Slug{}, shared.NewInvalidValueError("Slug", fmt.Sprintf("use no máximo %d caracteres", SlugMaxLength))
	}
	if !slugPattern.MatchString(value) {
		return Slug{}, shared.NewInvalidValueError("Slug", "use letras minúsculas, números e hífens (ex.: camisetas-masculinas)")
	}
	return Slug{value: value}, nil
}

// SlugFromText gera o slug a partir de um texto livre:
// "Camisetas Básicas!" → "camisetas-basicas".
func SlugFromText(text string) (Slug, error) {
	var b strings.Builder
	pendingHyphen := false

	for _, r := range strings.ToLower(text) {
		r = removeAccent(r)
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			// Qualquer sequência de outros caracteres vira um único hífen,
			// e nunca no começo.
			if pendingHyphen && b.Len() > 0 {
				b.WriteByte('-')
			}
			pendingHyphen = false
			b.WriteRune(r)
			continue
		}
		pendingHyphen = true
	}
	return NewSlug(b.String())
}

// RestoreSlug reconstrói a partir do banco, sem validar.
func RestoreSlug(value string) Slug {
	return Slug{value: value}
}

func (s Slug) String() string { return s.value }

// O Node usa normalize("NFD") para tirar acentos. A stdlib do Go não tem
// normalização Unicode (está em golang.org/x/text/unicode/norm), então aqui fica
// uma tabela com os acentos do português, já em minúsculas.
var accents = map[rune]rune{
	'á': 'a', 'à': 'a', 'â': 'a', 'ã': 'a', 'ä': 'a',
	'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
	'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i',
	'ó': 'o', 'ò': 'o', 'ô': 'o', 'õ': 'o', 'ö': 'o',
	'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u',
	'ç': 'c', 'ñ': 'n',
}

func removeAccent(r rune) rune {
	if plain, ok := accents[r]; ok {
		return plain
	}
	return r
}
