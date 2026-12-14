import { describe, expect, it } from 'vitest'
import type { AgentRouteHealth } from '@876/projects/route-health'

import {
  accountRefusal,
  clearAccountRefusal,
  refusalMessage,
} from './account-refusal.js'
import { classifyExit } from './classify.js'

const record = (change: Partial<AgentRouteHealth> = {}): AgentRouteHealth => ({
  id: 'local:claude|acct_1|*|*',
  scopeKey: 'claude|acct_1|*|*',
  harnessKey: 'claude',
  accountRef: 'acct_1',
  model: null,
  bucket: null,
  status: 'suspended',
  reason: 'auth',
  resetAt: null,
  detail: 'Account subscription refused (billing)',
  observedByExecutionId: 'agex_1',
  observedAt: 100,
  createdAt: 100,
  updatedAt: 100,
  ...change,
})

const ledgerOf = (routes: AgentRouteHealth[]) => ({
  routes: async () => routes,
  recordRoute: async (route: AgentRouteHealth) => {
    const at = routes.findIndex((row) => row.scopeKey === route.scopeKey)
    if (at >= 0) routes[at] = route
    else routes.push(route)
  },
})

describe('classifying a billing refusal', () => {
  it('ends as an auth refusal with the plain cause', () => {
    const end = classifyExit({
      exitCode: 1,
      signal: null,
      exitKnown: true,
      connected: false,
      managed: true,
      outputTail: 'Error: payment is past due',
      reportResult: null,
      maxRuntimeMs: null,
      cause: 'exit',
      detail: null,
    })
    expect(end.endReason).toBe('auth')
    expect(end.endClass).toBe('auth')
    expect(end.endDetail).toBe('Account subscription refused (billing)')
  })
})

describe('account refusal', () => {
  it('marks: a suspended auth record names the refused account', () => {
    expect(accountRefusal([record()], 'claude', 'acct_1')?.detail).toBe(
      'Account subscription refused (billing)'
    )
    expect(accountRefusal([record()], 'claude', 'acct_2')).toBeNull()
    expect(accountRefusal([record()], 'codex', 'acct_1')).toBeNull()
  })

  it('refuses with a message naming the cause', () => {
    expect(refusalMessage('claude2', record())).toContain(
      'Account claude2 is refused: Account subscription refused (billing)'
    )
  })

  it('clears after a success and then no longer refuses', async () => {
    const routes = [record()]
    const ledger = ledgerOf(routes)
    expect(await clearAccountRefusal(ledger, 'claude', 'acct_1', 200)).toBe(true)
    expect(accountRefusal(routes, 'claude', 'acct_1')).toBeNull()
    expect(await clearAccountRefusal(ledger, 'claude', 'acct_1', 300)).toBe(false)
  })

  it('never clears a refusal with an older or same-second observation', async () => {
    const routes = [record({ observedAt: 200 })]
    const ledger = ledgerOf(routes)
    expect(await clearAccountRefusal(ledger, 'claude', 'acct_1', 199)).toBe(false)
    expect(await clearAccountRefusal(ledger, 'claude', 'acct_1', 200)).toBe(false)
    expect(accountRefusal(routes, 'claude', 'acct_1')).not.toBeNull()
  })

  it('a newer refusal wins over an older healthy record', () => {
    const healthy = record({ status: 'healthy', observedAt: 150 })
    const again = record({ observedAt: 200 })
    expect(accountRefusal([again, healthy], 'claude', 'acct_1')).not.toBeNull()
  })
})
