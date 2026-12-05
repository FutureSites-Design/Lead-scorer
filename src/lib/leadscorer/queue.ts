/**
 * Eenvoudige wachtrij met maximaal aantal gelijktijdige taken en een
 * minimale tijd tussen starts. Zo blijven we binnen de rate limits van API's.
 */
export class RateLimitedQueue {
  private active = 0;
  private lastStart = 0;
  private waiting: Array<() => void> = [];

  constructor(
    private readonly concurrency: number,
    private readonly minIntervalMs = 0,
  ) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await task();
    } finally {
      this.active--;
      this.next();
    }
  }

  private acquire(): Promise<void> {
    return new Promise((resolve) => {
      this.waiting.push(resolve);
      this.next();
    });
  }

  private next() {
    if (this.active >= this.concurrency || this.waiting.length === 0) return;
    const wait = Math.max(0, this.lastStart + this.minIntervalMs - Date.now());
    if (wait > 0) {
      setTimeout(() => this.next(), wait);
      return;
    }
    const resolve = this.waiting.shift()!;
    this.active++;
    this.lastStart = Date.now();
    resolve();
    this.next();
  }
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly retryAfterMs?: number,
  ) {
    super(message);
  }
}

export function isRetryable(err: unknown): boolean {
  if (err instanceof HttpError) return err.status === 429 || err.status >= 500;
  if (err instanceof Error) {
    const code = (err as { cause?: { code?: string } }).cause?.code ?? "";
    return err.name === "TimeoutError" || ["ECONNRESET", "ETIMEDOUT", "EAI_AGAIN", "UND_ERR_SOCKET"].includes(code);
  }
  return false;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Herhaalt bij tijdelijke fouten (429, 5xx, netwerk) met oplopende wachttijd. */
export async function withRetry<T>(
  fn: () => Promise<T>,
  { retries = 3, baseDelayMs = 1000 }: { retries?: number; baseDelayMs?: number } = {},
): Promise<T> {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries || !isRetryable(err)) throw err;
      const retryAfter = err instanceof HttpError ? err.retryAfterMs : undefined;
      await sleep(retryAfter ?? baseDelayMs * 2 ** attempt);
      attempt++;
    }
  }
}

export function retryAfterMs(res: Response): number | undefined {
  const v = res.headers.get("retry-after");
  if (!v) return undefined;
  const s = Number(v);
  return Number.isFinite(s) ? Math.min(s * 1000, 60_000) : undefined;
}
