/**
 * O cursor que o cliente recebe e devolve: a chave de ordenação (ex.: `{ name, id }`) em JSON,
 * codificada em base64url. É opaco de propósito: o cliente só repassa o `nextCursor`, e a
 * forma da chave pode mudar sem quebrar o contrato. Não é segredo nem assinado: adulterar só
 * muda o ponto de partida da listagem, e a chave decodificada é validada pelo schema da rota.
 */
export function encodeCursor(key: unknown): string {
  return Buffer.from(JSON.stringify(key), "utf8").toString("base64url");
}

/** `undefined` se não for base64url de um JSON (o schema transforma isso em 400). */
export function decodeCursor(raw: string): unknown {
  try {
    return JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as unknown;
  } catch {
    return undefined;
  }
}
