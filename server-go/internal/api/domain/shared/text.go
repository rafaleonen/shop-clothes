package shared

import "strings"

// ParseNonEmptyText aplica a regra de texto obrigatório (nomes, títulos...):
// sem espaços nas pontas e nunca vazio.
//
// No Node isso é a classe base NonEmptyText. Go não tem herança, então cada VO
// (category.Name, product.Name...) é um tipo próprio que chama esta função no
// construtor. Assim o erro aponta o campo certo e o compilador não deixa
// trocar um nome pelo outro.
func ParseNonEmptyText(field, raw string) (string, error) {
	value := strings.TrimSpace(raw)
	if value == "" {
		return "", NewInvalidValueError(field, "não pode ser vazio")
	}
	return value, nil
}
