import { left, right, type Either } from "@/core/either";
import { ValueObject } from "@/core/value-object";
import { InvalidValueError } from "../errors/shared.errors";

interface SlugProps {
  value: string;
}

/** Identificador legível para URL: "camisetas-masculinas". Minúsculas, números e hífens simples. */
export class Slug extends ValueObject<SlugProps> {
  static readonly MAX_LENGTH = 100;
  private static readonly REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

  private constructor(props: SlugProps) {
    super(props);
  }

  /** Valida um slug já pronto (ex.: vindo da URL ou de um formulário). Aceita maiúsculas e espaços nas pontas. */
  static of(raw: string): Either<InvalidValueError, Slug> {
    const value = raw.trim().toLowerCase();

    if (value.length > Slug.MAX_LENGTH) {
      return left(
        new InvalidValueError(
          "Slug",
          `use no máximo ${Slug.MAX_LENGTH} caracteres`,
        ),
      );
    }
    if (!Slug.REGEX.test(value)) {
      return left(
        new InvalidValueError(
          "Slug",
          "use letras minúsculas, números e hífens (ex.: camisetas-masculinas)",
        ),
      );
    }
    return right(new Slug({ value }));
  }

  /** Gera o slug a partir de um texto livre: "Camisetas Básicas!" → "camisetas-basicas". */
  static fromText(text: string): Either<InvalidValueError, Slug> {
    const generated = text
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "") // remove acentos
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return Slug.of(generated);
  }

  /** Reconstrói a partir do banco, sem validar. */
  static restore(value: string): Slug {
    return new Slug({ value });
  }

  get value(): string {
    return this.props.value;
  }

  toString(): string {
    return this.value;
  }
}
