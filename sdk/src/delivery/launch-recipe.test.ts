import { describe, expect, it } from 'vitest'
import { launchRecipeSchema } from './launch-recipe.js'

describe('launch recipe schema', () => {
  const recipe = {
    executionId: 'exec_fixture',
    label: 'exec_fixture',
    machine: 'fixture',
    runtime: 'rex',
    cwd: '/checkout',
    command: ['codex', 'exec'],
    envFile: '/private/env.json',
    after: ['exec_dependency'],
    warnings: [],
    route: {
      harness: 'codex',
      model: 'gpt-6.2-sol',
      effort: null,
      account: 'codex',
    },
    checks: [{ name: 'quota', ok: false, message: 'Exhausted' }],
    advice: {
      usage: [
        {
          account: 'codex',
          window: '5h',
          usedPercent: 100,
          state: 'exhausted',
          readAt: null,
          stale: true,
        },
      ],
      machine: {
        availableMemoryMb: 2000,
        readAt: '2026-12-19T00:00:00Z',
        runningWorkers: 2,
      },
      suggestion: 'Try another account.',
    },
  }
  it('rejects unknown runtime values', () => {
    expect(
      launchRecipeSchema.safeParse({ ...recipe, runtime: 'process' }).success
    ).toBe(false)
    expect(
      launchRecipeSchema.safeParse({ ...recipe, runtime: 'none' }).success
    ).toBe(false)
  })
})
