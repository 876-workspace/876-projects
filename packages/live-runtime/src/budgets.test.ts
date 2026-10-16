import { describe, expect, it } from 'vitest'
import { budgetsPass, evaluateBudgets, PERFORMANCE_BUDGETS } from './budgets'
import type { BrokerTelemetry } from './broker'

function telemetry(overrides: Partial<BrokerTelemetry> = {}): BrokerTelemetry {
  return {
    checks: { total: 0, admitted: 0, denied: 0 },
    deniedByReason: {},
    checkLatencyMs: { count: 0, sum: 0, max: 0 },
    heals: { total: 0, released: 0, stillDenied: 0 },
    healLatencyMs: { count: 0, sum: 0, max: 0 },
    proofs: { minted: 0, offlineServed: 0 },
    attach: {},
    attachLatencyMs: { count: 0, sum: 0, max: 0 },
    evidence: { submitted: 0, revoked: 0 },
    observer: {},
    ...overrides,
  }
}

describe('performance budgets', () => {
  it('passes vacuously with no samples', () => {
    const verdicts = evaluateBudgets(telemetry())
    expect(verdicts).toHaveLength(4)
    expect(budgetsPass(verdicts)).toBe(true)
    expect(verdicts[0]?.observed).toBe('no samples yet')
  })

  it('passes healthy latencies and heal rates', () => {
    const verdicts = evaluateBudgets(
      telemetry({
        checkLatencyMs: { count: 100, sum: 1200, max: 40 },
        healLatencyMs: { count: 10, sum: 20000, max: 4000 },
        attachLatencyMs: { count: 5, sum: 2000, max: 800 },
        heals: { total: 20, released: 19, stillDenied: 1 },
      })
    )
    expect(budgetsPass(verdicts)).toBe(true)
  })

  it('fails breached average latency', () => {
    const verdicts = evaluateBudgets(
      telemetry({
        checkLatencyMs: {
          count: 10,
          sum: PERFORMANCE_BUDGETS.checkLatencyMs.avg * 10 + 1,
          max: 10,
        },
      })
    )
    const check = verdicts.find((v) => v.budget === 'checkLatencyMs')
    expect(check?.pass).toBe(false)
    expect(budgetsPass(verdicts)).toBe(false)
  })

  it('fails latency spikes even when the average holds', () => {
    const verdicts = evaluateBudgets(
      telemetry({
        checkLatencyMs: { count: 100, sum: 100, max: 5000 },
      })
    )
    expect(verdicts.find((v) => v.budget === 'checkLatencyMs')?.pass).toBe(
      false
    )
  })

  it('fails low heal success rates', () => {
    const verdicts = evaluateBudgets(
      telemetry({
        heals: { total: 10, released: 5, stillDenied: 5 },
      })
    )
    const heal = verdicts.find((v) => v.budget === 'healSuccessRate')
    expect(heal?.pass).toBe(false)
    expect(heal?.observed).toContain('50.0%')
  })
})
