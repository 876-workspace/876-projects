export interface TimingSummary {
  runs: number
  min: number
  max: number
  mean: number
  p50: number
  p95: number
}

export const SPIKE_BUDGETS = {
  /** ms per typed char, p95, desktop headless Chromium. */
  typingP95MsPerChar: 100,
  /** ms for spike-doc toNative + normalize round-trip. */
  smallRoundTripMs: 50,
  /** ms to mount the deterministic 1000-block plan. */
  longLoadMs: 5000,
  /** ms to serialize + normalize the 1000-block plan. */
  longRoundTripMs: 2000,
  /** Minified engine entry bytes. */
  engineBundleBytes: 350 * 1024,
} as const

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  const rank = Math.min(
    sorted.length - 1,
    Math.floor((p / 100) * sorted.length)
  )
  return sorted[rank] as number
}

export function summarize(samples: number[]): TimingSummary {
  const sorted = [...samples].sort((a, b) => a - b)
  const total = sorted.reduce((sum, value) => sum + value, 0)
  return {
    runs: sorted.length,
    min: sorted[0] ?? 0,
    max: sorted[sorted.length - 1] ?? 0,
    mean: sorted.length > 0 ? total / sorted.length : 0,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
  }
}

export function measureSync(fn: () => void, runs: number): TimingSummary {
  const samples: number[] = []
  for (let i = 0; i < runs; i += 1) {
    const start = performance.now()
    fn()
    samples.push(performance.now() - start)
  }
  return summarize(samples)
}

export async function measureAsync(
  fn: () => Promise<void>,
  runs: number
): Promise<TimingSummary> {
  const samples: number[] = []
  for (let i = 0; i < runs; i += 1) {
    const start = performance.now()
    await fn()
    samples.push(performance.now() - start)
  }
  return summarize(samples)
}

export function formatSummary(summary: TimingSummary): string {
  return `n=${summary.runs} min=${summary.min.toFixed(2)}ms p50=${summary.p50.toFixed(2)}ms p95=${summary.p95.toFixed(2)}ms max=${summary.max.toFixed(2)}ms`
}
