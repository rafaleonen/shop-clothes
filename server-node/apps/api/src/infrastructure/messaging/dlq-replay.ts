import type { ChannelModel, GetMessage, Options } from "amqplib";
import { deadLetterQueueOf, Headers } from "./topology";

/**
 * Reprocessamento da DLQ: tira mensagens de `{fila}.dlq` e as devolve à fila principal, para o
 * consumer tentar de novo (depois de corrigir o bug ou a dependência que fez a mensagem cair lá).
 *
 * - Republica **direto na fila** (exchange padrão, routing key = nome da fila), não na exchange
 *   de origem: só o consumer que falhou reprocessa; as outras filas ligadas ao mesmo evento já
 *   processaram a sua cópia.
 * - O consumer despacha pela routing key original, que o dead-lettering trocou pelo nome da DLQ.
 *   A cópia leva a original em `x-original-routing-key` (do header, se a mensagem passou pelo
 *   retry; senão, do `x-death` da fila principal).
 * - O `x-retry-count` recomeça (a mensagem volta com todas as tentativas) e os headers de
 *   dead-letter (`x-death`, `x-first-death-*`, `x-last-death-*`) saem.
 * - Mesmo `messageId`: a inbox continua deduplicando. Uma mensagem que caiu na DLQ não chegou a
 *   gravar na inbox (o rollback desfez), então é processada; uma já processada por outro caminho
 *   vira duplicata.
 * - Cada mensagem só sai da DLQ (ack) depois do confirm da cópia: se o processo morrer no meio,
 *   o pior caso é uma cópia a mais, que a inbox descarta (at-least-once, como o resto).
 */

export interface DlqReplayOptions {
  /** Fila principal (ex.: `api.payment`); a DLQ é `{queue}.dlq`. */
  queue: string;
  /** Máximo de mensagens tiradas da DLQ nesta rodada. */
  limit: number;
  /** Só lista: nenhuma mensagem sai da DLQ. */
  dryRun: boolean;
}

/** O que dá para saber de uma mensagem na DLQ sem processá-la. */
export interface DeadLetterSummary {
  messageId: string | null;
  /** Routing key de publicação; `null` = não deu para descobrir (a mensagem fica na DLQ). */
  routingKey: string | null;
  aggregateId: string | null;
  /** Motivo do último dead-letter (`rejected`, `expired`...). */
  reason: string | null;
  /** Tentativas antes da DLQ (`x-retry-count`). */
  retries: number;
  /** Quando caiu na DLQ (ISO 8601), se o broker informou. */
  deadLetteredAt: string | null;
}

export interface DlqReplayReport {
  queue: string;
  deadLetterQueue: string;
  /** Todas as mensagens tiradas da DLQ, na ordem. */
  messages: DeadLetterSummary[];
  /** Quantas voltaram para a fila principal (0 no dry-run). */
  replayed: number;
  /** Quantas continuam na DLQ: as do dry-run e as sem routing key original. */
  kept: number;
}

/** Headers que o broker põe no dead-letter: não fazem sentido na cópia reprocessada. */
const DEAD_LETTER_HEADERS = /^x-(death|first-death-|last-death-)/;

type HeaderMap = Record<string, unknown>;

interface DeathEntry {
  queue?: unknown;
  reason?: unknown;
  "routing-keys"?: unknown;
  time?: unknown;
}

const headersOf = (msg: GetMessage): HeaderMap =>
  msg.properties.headers ?? {};

const deathsOf = (headers: HeaderMap): DeathEntry[] =>
  Array.isArray(headers["x-death"]) ? (headers["x-death"] as DeathEntry[]) : [];

const stringOrNull = (value: unknown): string | null =>
  typeof value === "string" && value !== "" ? value : null;

/**
 * Routing key com que a mensagem foi publicada, para uma mensagem que está na DLQ de `queue`:
 * 1. `x-original-routing-key` (passou pelo retry);
 * 2. o `x-death` da fila principal: `routing-keys` guarda a key com que a mensagem chegou nela
 *    (o caso de quem foi direto para a DLQ, sem retry: mensagem inválida);
 * 3. nenhum dos dois: `null`.
 */
export function deadLetterRoutingKeyOf(msg: GetMessage, queue: string): string | null {
  const headers = headersOf(msg);
  const fromHeader = stringOrNull(headers[Headers.OriginalRoutingKey]);
  if (fromHeader) return fromHeader;

  const death = deathsOf(headers).find((entry) => entry.queue === queue);
  const keys = death?.["routing-keys"];
  return Array.isArray(keys) ? stringOrNull(keys[0]) : null;
}

export function summarizeDeadLetter(msg: GetMessage, queue: string): DeadLetterSummary {
  const headers = headersOf(msg);
  const lastDeath = deathsOf(headers)[0]; // o broker põe o mais recente primeiro
  const time = (lastDeath?.time as { value?: unknown } | undefined)?.value ?? lastDeath?.time;
  const retries = headers[Headers.RetryCount];
  return {
    messageId: stringOrNull(msg.properties.messageId),
    routingKey: deadLetterRoutingKeyOf(msg, queue),
    aggregateId: stringOrNull(headers[Headers.AggregateId]),
    reason: stringOrNull(lastDeath?.reason),
    retries: typeof retries === "number" && retries > 0 ? retries : 0,
    // AMQP guarda timestamp em segundos.
    deadLetteredAt: typeof time === "number" ? new Date(time * 1000).toISOString() : null,
  };
}

/** Propriedades da cópia que volta para a fila principal. */
export function toReplayPublishOptions(msg: GetMessage, routingKey: string): Options.Publish {
  const p = msg.properties;
  const headers = Object.fromEntries(
    Object.entries(headersOf(msg)).filter(
      ([key]) => key !== Headers.RetryCount && !DEAD_LETTER_HEADERS.test(key),
    ),
  );
  return {
    ...(typeof p.messageId === "string" ? { messageId: p.messageId } : {}),
    ...(typeof p.type === "string" ? { type: p.type } : {}),
    ...(typeof p.contentType === "string" ? { contentType: p.contentType } : {}),
    ...(typeof p.appId === "string" ? { appId: p.appId } : {}),
    ...(typeof p.timestamp === "number" ? { timestamp: p.timestamp } : {}),
    persistent: true,
    headers: { ...headers, [Headers.OriginalRoutingKey]: routingKey },
  };
}

/**
 * Tira até `limit` mensagens da DLQ de `queue` e, fora do dry-run, devolve à fila principal.
 * As mensagens que ficam (dry-run, ou sem routing key) só são devolvidas à DLQ no fim (nack com
 * requeue): devolver no meio faria o `get` seguinte pegar a mesma mensagem de novo.
 */
export async function replayDeadLetters(
  connection: ChannelModel,
  { queue, limit, dryRun }: DlqReplayOptions,
): Promise<DlqReplayReport> {
  const deadLetterQueue = deadLetterQueueOf(queue);
  const channel = await connection.createConfirmChannel();
  // O erro de um comando (ex.: checkQueue de fila inexistente) já rejeita a promise dele; sem
  // este listener, o mesmo erro emitido no canal derrubaria o processo.
  channel.on("error", () => undefined);
  const report: DlqReplayReport = { queue, deadLetterQueue, messages: [], replayed: 0, kept: 0 };
  const kept: GetMessage[] = [];

  try {
    // Falha (e fecha o canal) se alguma das duas não existe: melhor que publicar no vazio.
    await channel.checkQueue(queue);
    await channel.checkQueue(deadLetterQueue);

    while (report.messages.length < limit) {
      const msg = await channel.get(deadLetterQueue, { noAck: false });
      if (msg === false) break;

      const summary = summarizeDeadLetter(msg, queue);
      report.messages.push(summary);
      if (dryRun || summary.routingKey === null) {
        kept.push(msg);
        continue;
      }

      channel.sendToQueue(queue, msg.content, toReplayPublishOptions(msg, summary.routingKey));
      await channel.waitForConfirms();
      channel.ack(msg);
      report.replayed++;
    }

    for (const msg of kept) channel.nack(msg, false, true);
    report.kept = kept.length;
    return report;
  } finally {
    await channel.close().catch(() => undefined);
  }
}
