export type TestCard = {
  id: string;
  label: string;
  /** Cor do indicador de status no select. */
  tone: "success" | "danger" | "warning" | "neutral";
};

export const testCards: TestCard[] = [
  { "id": "0001", "label": "Final 0001 - Compra aprovada", "tone": "success" },
  { "id": "0002", "label": "Final 0002 - Recusado (sem saldo)", "tone": "danger" },
  { "id": "0003", "label": "Final 0003 - Gateway instável (aprova na 3ª tentativa)", "tone": "warning" },
  { "id": "0004", "label": "Final 0004 - Gateway fora do ar", "tone": "neutral" }
];
