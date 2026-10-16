import type { BrokerTelemetry } from './broker'

/**
 * Performance budgets (§15.4). Targets are [Design] starting values —
 * measure first, then tighten. The evaluator runs over in-memory broker
 * telemetry, so verdicts cover one daemon generation only.
 *
 * Telemetry carries avg/max (not full histograms), so latency budgets
 * check `avg <= target` with `max <= 4x target` as the spike guard.
 * This is a documented approximation until histogram sinks land.
 */

export const PERFORMANCE_BUDGETS = {
  /** Guard hot-path decision, local RPC. */
  checkLatencyMs: { avg: 50, max: 200 },
  /** Hold-and-heal cycle while the guard holds the call. */
  healLatencyMs: { avg: 5000, max: 20000 },
  /** Worker self-attach handshake. */
  attachLatencyMs: { avg: 1000, max: 10000 },
  /** Share of heals that release the held call. */
  healSuccessRate: 0.95,
} as const

export type BudgetVerdict = {
  budget: keyof typeof PERFORMANCE_BUDGETS
  pass: boolean
  /** Human-readable observed value, or 'no samples yet'. */
  observed: string
  detail: string
}

type Latency = { count: number; sum: number; max: number }

function latencyVerdict(
  budget: 'checkLatencyMs' | 'healLatencyMs' | 'attachLatencyMs',
  observed: Latency
): BudgetVerdict {
  const target = PERFORMANCE_BUDGETS[budget]
  if (observed.count === 0)
    return {
      budget,
      pass: true,
      observed: 'no samples yet',
      detail: 'no samples in this daemon generation',
    }
  const avg = observed.sum / observed.count
  const pass = avg <= target.avg && observed.max <= target.max
  return {
    budget,
    pass,
    observed: `avg ${avg.toFixed(1)}ms max ${observed.max.toFixed(1)}ms over ${observed.count}`,
    detail: pass
      ? `within avg<=${target.avg}ms max<=${target.max}ms`
      : `exceeds avg<=${target.avg}ms max<=${target.max}ms`,
  }
}

export function evaluateBudgets(telemetry: BrokerTelemetry): BudgetVerdict[] {
  const verdicts: BudgetVerdict[] = [
    latencyVerdict('checkLatencyMs', telemetry.checkLatencyMs),
    latencyVerdict('healLatencyMs', telemetry.healLatencyMs),
    latencyVerdict('attachLatencyMs', telemetry.attachLatencyMs),
  ]
  const { total, released } = telemetry.heals
  if (total === 0) {
    verdicts.push({
      budget: 'healSuccessRate',
      pass: true,
      observed: 'no samples yet',
      detail: 'no heals in this daemon generation',
    })
  } else {
    const rate = released / total
    const target = PERFORMANCE_BUDGETS.healSuccessRate
    verdicts.push({
      budget: 'healSuccessRate',
      pass: rate >= target,
      observed: `${(rate * 100).toFixed(1)}% (${released}/${total})`,
      detail:
        rate >= target
          ? `at or above ${(target * 100).toFixed(0)}%`
          : `below ${(target * 100).toFixed(0)}% target`,
    })
  }
  return verdicts
}

export function budgetsPass(verdicts: BudgetVerdict[]): boolean {
  return verdicts.every((verdict) => verdict.pass)
}
