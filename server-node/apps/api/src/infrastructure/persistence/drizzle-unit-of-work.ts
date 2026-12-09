import type { Either } from "@/core/either";
import type {
  Repositories,
  UnitOfWork,
} from "@/application/ports/unit-of-work";
import type { Database } from "./client";
import { createRepositories } from "./repositories";

/**
 * UnitOfWork com transação do Postgres (`db.transaction`).
 *
 * O Drizzle faz COMMIT quando o callback resolve e ROLLBACK quando ele lança. Como os nossos
 * erros de negócio são `left` (não exceção), um `left` é convertido numa exceção interna para
 * forçar o rollback e desconvertido logo depois: quem chama recebe o mesmo `left`.
 */
export class DrizzleUnitOfWork implements UnitOfWork {
  constructor(private readonly db: Database) {}

  async run<L, R>(
    work: (repositories: Repositories) => Promise<Either<L, R>>,
  ): Promise<Either<L, R>> {
    // Guardado fora do callback: um objeto (e não `let`) para o TS não estreitar para `undefined`.
    const rolledBack: { result?: Either<L, R> } = {};

    try {
      return await this.db.transaction(async (tx) => {
        const result = await work(createRepositories(tx));
        if (result.isLeft()) {
          rolledBack.result = result;
          throw ROLLBACK;
        }
        return result;
      });
    } catch (error) {
      if (error === ROLLBACK && rolledBack.result) return rolledBack.result;
      throw error;
    }
  }
}

/** Sinal interno de rollback; nunca escapa do `run`. */
const ROLLBACK = new Error("UnitOfWork: rollback por left");
