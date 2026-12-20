import { describe, expect, it, vi } from 'vitest'
import { createProjectsClient } from '../client.js'
import { testCredential } from '../test-credential.js'
import { launchRecipeInputSchema, launchRecipeSchema } from './launch-recipe.js'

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
  it('accepts advisory failures and dependency IDs', () => {
    expect(launchRecipeSchema.parse(recipe)).toEqual(recipe)
  })
  it('posts the target-machine fields and reads the canonical recipe', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      new Response(JSON.stringify({ data: recipe, error: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    )
    const client = createProjectsClient({
      baseUrl: 'https://projects.example.test',
      credential: testCredential().credential,
      fetch,
    })
    const draft = launchRecipeInputSchema.parse(recipe)
    expect(draft).not.toHaveProperty('label')
    expect(draft).not.toHaveProperty('after')
    const result = await client.delivery.delegations.recipe(
      'org_fixture',
      'exec_parent',
      draft
    )
    expect(result.data).toEqual(recipe)
    expect(fetch).toHaveBeenCalledWith(
      'https://projects.example.test/v1/organizations/org_fixture/delivery/executions/exec_parent/launch-recipes',
      expect.objectContaining({ method: 'POST' })
    )
  })
  it('rejects unknown runtime values', () => {
    expect(
      launchRecipeSchema.safeParse({ ...recipe, runtime: 'process' }).success
    ).toBe(false)
    expect(
      launchRecipeSchema.safeParse({ ...recipe, runtime: 'none' }).success
    ).toBe(false)
  })
})
