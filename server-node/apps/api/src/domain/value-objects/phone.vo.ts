import { left, right, type Either } from "@/core/either";
import { ValueObject } from "@/core/value-object";
import { InvalidValueError } from "@/domain/errors/shared.errors";

interface EmailProps {
  value: string;
}

export class Phone extends ValueObject<EmailProps> {
  private static readonly REGEX = /^\d{10,13}$/;

  private constructor(props: EmailProps) {
    super(props);
  }

  static create(input: string): Either<InvalidValueError, Phone> {
    const digits = input.replace(/\D/g, "");

    if (!Phone.REGEX.test(digits)) {
      return left(new InvalidValueError("Phone", "Invalid phone."));
    }

    return right(new Phone({ value: digits }));
  }

  static restore(value: string): Phone {
    return new Phone({ value });
  }

  get value(): string {
    return this.props.value;
  }

  formatted(): string {
    return this.value.length === 11
      ? this.value.replace(/(\d{2})(\d{5})(\d{4})/, "($1) $2-$3")
      : this.value.replace(/(\d{2})(\d{4})(\d{4})/, "($1) $2-$3");
  }
}
