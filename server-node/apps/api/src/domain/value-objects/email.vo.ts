import { left, right, type Either } from "@/core/either";
import { ValueObject } from "@/core/value-object";
import { InvalidValueError } from "../errors/shared.errors";

interface EmailProps {
  value: string;
}

export class Email extends ValueObject<EmailProps> {
  private static readonly REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  private static readonly MAX_CHARACTERES = 255;

  private constructor(props: EmailProps) {
    super(props);
  }

  static create(raw: string): Either<InvalidValueError, Email> {
    const normalized = raw.trim().toLowerCase();

    if (normalized.length === 0) {
      return left(new InvalidValueError("email", "Email is mandatory"));
    }

    if (normalized.length > Email.MAX_CHARACTERES) {
      return left(new InvalidValueError("email", "Email too long."));
    }

    if (!Email.REGEX.test(normalized)) {
      return left(new InvalidValueError("email", "Invalid email."));
    }

    return right(new Email({ value: normalized }));
  }

  static restore(value: string): Email {
    return new Email({ value });
  }

  get value(): string {
    return this.props.value;
  }
}
