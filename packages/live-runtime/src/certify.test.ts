import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CERTIFY_SUITE_VERSION, runCertifySuite } from './certify'

describe('runCertifySuite', () => {
  it.each([
    'codex',
    'claude-code',
    'muse-code',
    'gemini-cli',
    'cursor',
    'copilot-cli',
  ] as const)(
    'proves the fake-harness matrix for %s',
    async (harness) => {
      const homeDir = await mkdtemp(join(tmpdir(), 'live-certify-'))
      const report = await runCertifySuite(harness, {
        homeDir,
        platform: 'linux',
        harnessVersion: '9.9.9-test',
      })
      const failures = report.results.filter((result) => !result.pass)
      expect(
        failures.map((failure) => `${failure.id}: ${failure.detail}`),
        'certify failures'
      ).toEqual([])
      expect(report.results.length).toBeGreaterThan(20)
      expect(report.runtimeLevel).toBe('L2')
      // v1 ceiling: the fake matrix proves the runtime, never harness
      // execution, so certified harnesses land at L1.
      expect(report.level).toBe('L1')
      expect(report.integration.executionProven).toBe(false)
      expect(report.suiteVersion).toBe(CERTIFY_SUITE_VERSION)
      expect(report.harnessVersion).toBe('9.9.9-test')
      expect(report.capability).toMatchObject({
        harness,
        runtimeLevel: 'L2',
        provenance: 'fake-harness-suite',
      })
      const groups = new Set(report.results.map((result) => result.group))
      expect([...groups].sort()).toEqual([
        'guard-failure',
        'infrastructure',
        'lifecycle',
        'reconciliation',
        'repair',
        'silent-absence',
        'soak',
        'tool-coverage',
      ])
    },
    60_000
  )

  it('reports install state without certifying enforcement from it', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'live-certify-'))
    const { installGuardHooks } = await import('./install')
    await installGuardHooks('codex', 'user', {
      homeDir,
      platform: 'linux',
    })
    const report = await runCertifySuite('codex', {
      homeDir,
      platform: 'linux',
    })
    expect(report.integration.userInstall.state).toBe('current')
    // Installed config is not execution proof.
    expect(report.integration.executionProven).toBe(false)
    expect(report.level).toBe('L1')
  })
})
