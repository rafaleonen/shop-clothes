import type { Store, StoredFile, StoreFile, UploadFile } from "@/application/ports/store";

/**
 * Store em memória. Consome o stream inteiro (só em teste: o adaptador real envia em partes)
 * e só grava se ele terminar sem erro, como o S3: um upload cancelado não deixa nada na key.
 * `failWith` faz o próximo upload falhar depois de consumir o stream (storage fora do ar).
 */
export class InMemoryStore implements Store {
  static readonly BASE_URL = "http://storage.test/bucket";

  readonly files = new Map<string, StoreFile>();
  failWith: Error | null = null;

  async upload({ key, body, contentType }: UploadFile): Promise<StoredFile> {
    const chunks: Buffer[] = [];
    for await (const chunk of body) chunks.push(Buffer.from(chunk as Uint8Array));

    if (this.failWith) throw this.failWith;

    this.files.set(key, { key, body: Buffer.concat(chunks), contentType });
    return { key, url: `${InMemoryStore.BASE_URL}/${key}` };
  }

  getByKey(key: string): Promise<StoreFile | null> {
    return Promise.resolve(this.files.get(key) ?? null);
  }
}
