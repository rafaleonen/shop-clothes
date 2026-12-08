/**
 * Quem gera o id é a aplicação, não o banco.
 *
 * Vantagem: o caso de uso conhece o id ANTES de salvar, o que permite montar
 * eventos e relações na mesma transação. E o teste vira determinístico.
 */

export interface IdGenerator {
  generate(): string;
}
