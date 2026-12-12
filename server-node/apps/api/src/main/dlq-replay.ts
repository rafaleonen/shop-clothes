/**
 * Reprocessa a DLQ de um consumer da api: devolve as mensagens de `{fila}.dlq` à fila principal.
 * Rode depois de corrigir a causa (bug, dependência fora do ar), com o worker de pé para consumir.
 *
 *   pnpm dlq:replay api.payment               reprocessa até 100 mensagens
 *   pnpm dlq:replay api.payment --limit 10    até 10
 *   pnpm dlq:replay api.payment --dry-run     só lista (nada sai da DLQ)
 *
 * Aceita o nome com ou sem o `.dlq`. Usa o RABBITMQ_URL do ambiente (.env). Regras do
 * reprocessamento em infrastructure/messaging/dlq-replay.ts.
 */
import { parseArgs } from "node:util";
import { connect } from "amqplib";
import { loadConfig } from "@/infrastructure/config/env";
import { replayDeadLetters, type DlqReplayReport } from "@/infrastructure/messaging/dlq-replay";

const DEFAULT_LIMIT = 100;
const USAGE = "uso: pnpm dlq:replay <fila> [--limit N] [--dry-run]";

function parseCli(argv: string[]) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      limit: { type: "string", default: String(DEFAULT_LIMIT) },
      "dry-run": { type: "boolean", default: false },
    },
  });
  const [name] = positionals;
  const limit = Number(values.limit);
  if (positionals.length !== 1 || !name || !Number.isInteger(limit) || limit <= 0) {
    throw new Error(USAGE);
  }
  return { queue: name.replace(/\.dlq$/, ""), limit, dryRun: values["dry-run"] };
}

function print(report: DlqReplayReport, dryRun: boolean): void {
  const out = (line: string) => process.stdout.write(`${line}\n`);
  if (report.messages.length > 0) {
    console.table(report.messages); // eslint-disable-line no-console -- saída de CLI, não log
  }
  out(
    dryRun
      ? `${report.deadLetterQueue}: ${report.messages.length} mensagem(ns) listada(s), nenhuma reprocessada (--dry-run).`
      : `${report.deadLetterQueue}: ${report.replayed} reprocessada(s) em ${report.queue}; ${report.kept} continua(m) na DLQ.`,
  );
  if (!dryRun && report.kept > 0) {
    out("As que ficaram não têm a routing key original (x-original-routing-key nem x-death): veja no painel do RabbitMQ.");
  }
}

async function main(): Promise<void> {
  const options = parseCli(process.argv.slice(2));
  const config = loadConfig({ ...process.env, LOG_LEVEL: "silent" });
  const connection = await connect(config.RABBITMQ_URL);
  try {
    print(await replayDeadLetters(connection, options), options.dryRun);
  } finally {
    await connection.close();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
