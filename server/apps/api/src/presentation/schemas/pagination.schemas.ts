import { z } from "zod";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "@/core/pagination";
import { decodeCursor } from "@/presentation/pagination/cursor";

/**
 * `?cursor=&pageSize=` de toda listagem. O `cursor` é o `nextCursor` da resposta anterior;
 * aqui ele é decodificado e validado contra a chave da listagem (`key`), então o controller
 * recebe a chave já tipada. Cursor adulterado ou de outra listagem → 400.
 */
export const cursorQuerySchema = <T extends z.ZodType>(key: T) =>
  z.object({
    cursor: z
      .string()
      .transform((raw, ctx): z.output<T> => {
        const parsed = key.safeParse(decodeCursor(raw));
        if (!parsed.success) {
          ctx.addIssue({ code: "custom", message: "cursor inválido" });
          return z.NEVER;
        }
        return parsed.data;
      })
      .optional() // depois do transform: a chave fica opcional, e não `T | undefined`
      .describe("O `nextCursor` da página anterior. Ausente: primeira página."),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE_SIZE)
      .default(DEFAULT_PAGE_SIZE)
      .describe(`Itens por página, até ${MAX_PAGE_SIZE}. Padrão: ${DEFAULT_PAGE_SIZE}.`),
  });

/** Resposta paginada: `{ items, pageSize, nextCursor }`. */
export const pageSchema = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item).readonly(),
    pageSize: z.number().int(),
    nextCursor: z
      .string()
      .nullable()
      .describe("Passe em `?cursor=` para a próxima página. null: esta é a última."),
  });

/** Chave de listagens ordenadas por nome (produtos, usuários). */
export const nameCursorSchema = z.object({ name: z.string(), id: z.uuid() });
