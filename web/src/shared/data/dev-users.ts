/**
 * Usuários do seed de desenvolvimento (`server/contracts/db/seed.sql`), para o login rápido do
 * header. Todos têm a mesma senha. Só faz sentido com o banco populado pelo seed.
 */
export const DEV_PASSWORD = "senha123";

export type DevUser = {
  name: string;
  email: string;
  role: "Cliente" | "Admin";
  /** Sessão aberta pelo login do header: clientes na loja, admins no painel. */
  audience: "store" | "admin";
};

export const devUsers: DevUser[] = [
  { name: "Ana", email: "ana@shop.local", role: "Cliente", audience: "store" },
  { name: "Bruno", email: "bruno@shop.local", role: "Cliente", audience: "store" },
  { name: "Maria", email: "maria@shop.local", role: "Cliente", audience: "store" },
  { name: "Carlos", email: "carlos@shop.local", role: "Admin", audience: "admin" },
];
