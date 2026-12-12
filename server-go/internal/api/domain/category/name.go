package category

import "github.com/rafaleonen/shop-clothes/server-go/internal/api/domain/shared"

// Name é o nome da categoria (CategoryName no Node). Dentro do pacote category,
// o nome curto basta: quem usa de fora lê category.Name.
//
// Value object em Go:
//   - o campo é não exportado, então de fora só se cria por NewName (validado)
//     ou RestoreName (vindo do banco);
//   - é imutável: não há método que altere value; "mudar" é criar outro;
//   - a struct é comparável, então a igualdade por valor é o próprio ==,
//     sem precisar de equals().
//
// O valor zero (Name{}) existe e é vazio: o compilador não impede. Por isso o
// domínio só recebe Name de quem passou pelos construtores.
type Name struct {
	value string
}

// NewName valida um texto vindo de fora (HTTP, formulário).
func NewName(raw string) (Name, error) {
	value, err := shared.ParseNonEmptyText("CategoryName", raw)
	if err != nil {
		return Name{}, err
	}
	return Name{value: value}, nil
}

// RestoreName reconstrói a partir do banco, sem validar.
func RestoreName(value string) Name {
	return Name{value: value}
}

func (n Name) String() string { return n.value }
