// Vertex AI answers HTTP 429 RESOURCE_EXHAUSTED when a burst exceeds the project's quota.
// The request itself is fine, so wait and try again instead of failing the whole review
// (VBL, 18 Nov). Other errors are returned at once.

export function isRateLimitError(error: unknown): boolean {
  const value = error && typeof error === "object" ? error as Record<string, any> : {};
  const status = Number(value.status ?? value.code ?? value.error?.code);
  return status === 429 || /\b429\b|RESOURCE_EXHAUSTED/i.test(String(value.message ?? error ?? ""));
}

export async function withRateLimitRetry<T>(call: () => Promise<T>, options: {
  delaysMs?: readonly number[]; sleep?: (ms: number) => Promise<void>;
} = {}): Promise<T> {
  const delays = options.delaysMs ?? [15_000, 45_000, 90_000]; // third wait added 19 Nov (Shree Cement Execution still 429 after 60 s)
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let attempt = 0; ; attempt += 1) {
    try { return await call(); }
    catch (error) {
      if (attempt >= delays.length || !isRateLimitError(error)) throw error;
      await sleep(delays[attempt]);
    }
  }
}
