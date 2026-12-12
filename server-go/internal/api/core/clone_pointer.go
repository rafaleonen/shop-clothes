package core

// ClonePtr devolve um ponteiro para uma cópia de *p (nil continua nil).
func ClonePtr[T any](p *T) *T {
	if p == nil {
		return nil
	}
	c := *p
	return &c
}
