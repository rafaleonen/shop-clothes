/**
 * Agenda tarefas para depois (processamento do gateway, novas tentativas do webhook).
 * Atrás de uma interface para o shutdown cancelar o que ficou pendente.
 */
export interface Scheduler {
  schedule(delayMs: number, task: () => void | Promise<void>): void;
  /** Cancela tudo o que ainda não rodou e devolve quantas tarefas foram canceladas. */
  cancelAll(): number;
}

export class TimerScheduler implements Scheduler {
  private readonly timers = new Set<NodeJS.Timeout>();

  constructor(private readonly onError: (error: unknown) => void) {}

  schedule(delayMs: number, task: () => void | Promise<void>): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      // Erro síncrono ou rejeição: os dois vão para o onError, sem derrubar o processo.
      Promise.resolve().then(task).catch(this.onError);
    }, delayMs);
    this.timers.add(timer);
  }

  cancelAll(): number {
    const pending = this.timers.size;
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    return pending;
  }
}
