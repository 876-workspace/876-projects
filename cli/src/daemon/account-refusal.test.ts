import { describe, expect, it } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AgentRouteHealth } from '@876/projects/route-health'

import {
  accountRefusal,
  authRefusalDetail,
  clearAccountRefusal,
  describeInstall,
  installRefusalRecord,
  installScope,
  otherInstallRefusals,
} from './account-refusal.js'
import { classifyExit } from './classify.js'

const HZ = 'install:hz-main:~/.codex'
const POWERHOUSE = 'install:powerhouse:~/.codex'

const record = (change: Partial<AgentRouteHealth> = {}): AgentRouteHealth => ({
  ...installRefusalRecord({
    harness: 'claude',
    accountRef: 'acct_1',
    install: HZ,
    detail: 'Account subscription refused (billing)',
    observedAt: 100,
    observedByExecutionId: 'agex_1',
  }),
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
  it('names the machine and recovery command for a revoked Codex refresh token', async () => {
    const home = await mkdtemp(join(tmpdir(), 'codex-auth-refusal-'))
    try {
      await mkdir(join(home, '.876'))
      await writeFile(
        join(home, '.876', 'machine.json'),
        JSON.stringify({ label: 'test-machine' })
      )
      const end = classifyExit({
        exitCode: 1,
        signal: null,
        exitKnown: true,
        connected: false,
        managed: true,
        outputTail: 'Your access token could not be refreshed because your refresh token was revoked. Please log out and sign in again.',
        reportResult: null,
        maxRuntimeMs: null,
        cause: 'exit',
        detail: null,
        launch: { harness: 'codex', model: 'gpt' },
      })
      expect(end.endReason).toBe('auth')
      expect(
        await authRefusalDetail(
          'codex',
          end.endDetail!,
          home
        )
      ).toBe(
        'Codex refresh token revoked on test-machine. Sign in separately on that machine with codex login --device-auth.'
      )
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  })

  it('marks: a suspended auth record names the refused install of the account', () => {
    expect(accountRefusal([record()], 'claude', 'acct_1', HZ)?.detail).toBe(
      'Account subscription refused (billing)'
    )
    expect(accountRefusal([record()], 'claude', 'acct_2', HZ)).toBeNull()
    expect(accountRefusal([record()], 'codex', 'acct_1', HZ)).toBeNull()
  })

  it('never refuses another install of the same account, which only hears about it', () => {
    expect(accountRefusal([record()], 'claude', 'acct_1', POWERHOUSE)).toBeNull()
    expect(
      otherInstallRefusals([record()], 'claude', 'acct_1', POWERHOUSE).map(
        (other) => describeInstall(other.bucket ?? '')
      )
    ).toEqual(['~/.codex on machine hz-main'])
    expect(otherInstallRefusals([record()], 'claude', 'acct_1', HZ)).toEqual([])
  })

  it('names an install by machine and config folder', () => {
    expect(
      installScope('powerhouse', 'codex', { CODEX_HOME: '/root/.codex-work' }, '/root')
    ).toBe('install:powerhouse:~/.codex-work')
    expect(installScope('hz-main', 'codex', {}, '/root')).toBe(
      'install:hz-main:~/.codex'
    )
  })

  it('clears after a success on that install and then no longer refuses', async () => {
    const routes = [record()]
    const ledger = ledgerOf(routes)
    expect(await clearAccountRefusal(ledger, 'claude', 'acct_1', POWERHOUSE, 200)).toBe(false)
    expect(await clearAccountRefusal(ledger, 'claude', 'acct_1', HZ, 200)).toBe(true)
    expect(accountRefusal(routes, 'claude', 'acct_1', HZ)).toBeNull()
    expect(await clearAccountRefusal(ledger, 'claude', 'acct_1', HZ, 300)).toBe(false)
  })

  it('never clears a refusal with an older or same-second observation', async () => {
    const routes = [record({ observedAt: 200 })]
    const ledger = ledgerOf(routes)
    expect(await clearAccountRefusal(ledger, 'claude', 'acct_1', HZ, 199)).toBe(false)
    expect(await clearAccountRefusal(ledger, 'claude', 'acct_1', HZ, 200)).toBe(false)
    expect(accountRefusal(routes, 'claude', 'acct_1', HZ)).not.toBeNull()
  })

  it('a newer refusal wins over an older healthy record', () => {
    const healthy = record({ status: 'healthy', observedAt: 150 })
    const again = record({ observedAt: 200 })
    expect(accountRefusal([again, healthy], 'claude', 'acct_1', HZ)).not.toBeNull()
  })
})
