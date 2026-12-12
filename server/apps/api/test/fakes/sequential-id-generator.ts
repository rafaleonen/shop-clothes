import type { IdGenerator } from "@/application/ports/id-generator";

/** Ids previsíveis: "<prefix>-1", "<prefix>-2"... na ordem em que são pedidos. */
export class SequentialIdGenerator implements IdGenerator {
  private count = 0;

  constructor(private readonly prefix = "id") {}

  generate(): string {
    this.count++;
    return `${this.prefix}-${this.count}`;
  }
}
