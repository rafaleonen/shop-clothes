import { ValueObject } from "./value-object";

/**
 * Entidade: tem identidade que persiste no tempo.
 * Duas entidades são iguais se forem do mesmo tipo e tiverem o mesmo id,
 * mesmo que todos os outros atributos sejam diferentes.
 *
 * O id é recebido pronto: quem gera é a factory (ex.: Consulta.agendar())
 * e quem reconstrói do banco é o mapper do repositório.
 */
export abstract class Entity<Props, Id = string> {
  protected props: Props;
  private readonly _id: Id;

  protected constructor(id: Id, props: Props) {
    this._id = id;
    this.props = props;
  }

  get id(): Id {
    return this._id;
  }

  equals(other?: Entity<unknown, Id> | null): boolean {
    if (other === null || other === undefined) return false;
    if (other === this) return true;
    if (other.constructor !== this.constructor) return false;

    // permite ids que são value objects (ex.: ConsultaId)
    if (this._id instanceof ValueObject && other._id instanceof ValueObject) {
      return this._id.equals(other._id);
    }
    return this._id === other._id;
  }
}
