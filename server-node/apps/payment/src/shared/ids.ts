import { randomUUID } from "node:crypto";

export type IdPrefix = "pay" | "ref" | "evt";

/** Gera ids com prefixo legível (`pay_…`, `ref_…`, `evt_…`), como os gateways reais. */
export type IdGenerator = (prefix: IdPrefix) => string;

export const randomIds: IdGenerator = (prefix) => `${prefix}_${randomUUID()}`;
