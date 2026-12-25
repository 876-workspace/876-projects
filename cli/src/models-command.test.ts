import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'

vi.mock('./daemon/preflight.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./daemon/preflight.js')>()
  return {
    ...actual,
    resolveHarnessModels: async () => ['gpt-6.2-sol', 'tool-only-model'],
  }
})

vi.mock('./daemon/delegations.js', () => ({
  resolveDelegationApi: async () => ({
    organizationId: 'org_1',
    projects: {
      delivery: {
        catalog: {
          harnessModels: async () => ({
            data: {
              has_more: false,
              data: [
                {
                  harnessKey: 'codex',
                  modelKey: 'gpt-6.2-sol',
                  rawModelIdentifier: 'gpt-6.2-sol',
                  displayName: 'GPT Sol',
                  status: 'active',
                  lastSeenAt: 1,
                  id: 'a',
                  optionDescriptors: [
                    {
                      type: 'select',
                      semanticKey: 'reasoning.effort',
                      rawKey: 'effort',
                      options: ['low', 'high'],
                    },
                  ],
                },
              ],
            },
          }),
        },
      },
    },
  }),
}))

import { commandModels } from './models-command.js'

it('prints the models json shape', async () => {
  const homeDir = await mkdtemp(join(tmpdir(), '876-models-cmd-'))
  try {
    await mkdir(join(homeDir, '.876'), { recursive: true })
    await writeFile(join(homeDir, '.876', 'accounts.json'), '{}')
    const lines: string[] = []
    const code = await commandModels(
      { homeDir, pathDirs: [], platform: 'linux', pathSeparator: ':' },
      { log: (m) => lines.push(m) },
      ['--json', '--harness', 'codex']
    )
    expect(code).toBe(0)
    const parsed = JSON.parse(lines.join('\n'))
    expect(parsed.ok).toBe(true)
    expect(parsed.models[0]).toEqual({
      harness: 'codex',
      id: 'gpt-6.2-sol',
      displayName: 'GPT Sol',
      alias: 'sol',
      status: 'active',
      efforts: ['low', 'high'],
      runnable: expect.any(Boolean),
      source: 'catalog+tool',
    })
    expect(
      parsed.models.find(
        (model: { id: string }) => model.id === 'tool-only-model'
      )
    ).toMatchObject({
      source: 'tool',
      harness: 'codex',
    })
  } finally {
    await rm(homeDir, { recursive: true, force: true })
  }
})
