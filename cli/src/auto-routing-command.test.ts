import { expect, it, vi } from 'vitest'
import type { HostEnvironment } from './env.js'

const mocks = vi.hoisted(() => ({
  routing: vi.fn(),
  prepare: vi.fn(),
  ready: vi.fn(),
  preflight: vi.fn(),
  binary: vi.fn(),
}))
vi.mock('./projects.js', async (original) => ({
  ...(await original<typeof import('./projects.js')>()),
  resolveLaunchProjectsConfig: () => ({ data: {}, error: null }),
  createLaunchProjectsClient: () => ({
    agentRouting: mocks.routing,
    prepareDelegation: mocks.prepare,
  }),
}))
vi.mock('./integration/credentials.js', async (original) => ({
  ...(await original<typeof import('./integration/credentials.js')>()),
  readCredentials: async () => null,
}))
vi.mock('./launch.js', async (original) => ({
  ...(await original<typeof import('./launch.js')>()),
  runLaunchPreflight: mocks.preflight,
}))
vi.mock('./supervisor.js', async (original) => ({
  ...(await original<typeof import('./supervisor.js')>()),
  startDetachedSupervisor: mocks.ready,
}))
vi.mock('./harnesses/shared.js', async (original) => ({
  ...(await original<typeof import('./harnesses/shared.js')>()),
  findBinary: mocks.binary,
}))
const { commandAgentDelegate, runCli } = await import('./cli.js')

it('routes auto through installed policy candidates and preserves the requested and resolved identities', async () => {
  mocks.routing.mockResolvedValue({
    data: {
      policy: {
        harnessOrder: ['codex'],
        modelsByHarness: { codex: 'model-key' },
      },
      resolvedModels: { codex: 'native-model' },
    },
    error: null,
  })
  mocks.binary.mockImplementation(async (_env, names: string[]) =>
    names.includes('codex') ? '/bin/codex' : null
  )
  mocks.preflight.mockResolvedValue({ ok: true, steps: [] })
  mocks.prepare.mockResolvedValue({
    data: { executionId: 'child', claim: 'claim', claimExpiresAt: 9999999999 },
    error: null,
  })
  mocks.ready.mockResolvedValue({
    ok: true,
    executionId: 'child',
    status: 'connected',
  })
  const lines: string[] = []
  const env: HostEnvironment = {
    homeDir: '/tmp',
    pathDirs: ['/bin'],
    platform: 'linux',
    pathSeparator: ':',
  }
  const code = await commandAgentDelegate(
    env,
    { log: (line) => lines.push(line) },
    [
      '--json',
      '--run',
      'run',
      '--parent-execution',
      'parent',
      '--issue',
      'issue',
      '--task',
      'task',
      '--brief',
      'brief',
      '--harness',
      'auto',
      '--model',
      'auto',
    ]
  )
  expect(code).toBe(0)
  expect(mocks.prepare).toHaveBeenCalledWith(
    'run',
    expect.objectContaining({
      harness: 'codex',
      model: 'native-model',
      requestedHarness: 'auto',
      requestedModel: 'auto',
    })
  )
  expect(JSON.parse(lines[0]!)).toMatchObject({
    executionId: 'child',
    harness: 'codex',
    model: 'native-model',
    status: 'connected',
  })
})

it('uses automatic routing for a prompted tracked agent run', async () => {
  mocks.routing.mockResolvedValue({
    data: {
      policy: {
        harnessOrder: ['codex'],
        modelsByHarness: { codex: 'model-key' },
      },
      resolvedModels: { codex: 'native-model' },
    },
    error: null,
  })
  mocks.binary.mockImplementation(async (_env, names: string[]) =>
    names.includes('codex') ? '/bin/codex' : null
  )
  mocks.preflight.mockResolvedValue({ ok: true, steps: [] })
  mocks.ready
    .mockReset()
    .mockResolvedValue({ ok: true, executionId: 'child', status: 'connected' })
  const lines: string[] = []
  const env: HostEnvironment = {
    homeDir: '/tmp',
    pathDirs: ['/bin'],
    platform: 'linux',
    pathSeparator: ':',
  }
  const code = await runCli(
    [
      'agent',
      'run',
      'auto',
      '--run',
      'run',
      '--parent-execution',
      'parent',
      '--issue',
      'issue',
      '--prompt',
      'Do the work',
      '--model',
      'auto',
      '--json',
    ],
    env,
    { log: (line) => lines.push(line) }
  )
  expect(code).toBe(0)
  expect(mocks.ready).toHaveBeenCalledWith(
    expect.objectContaining({
      request: expect.objectContaining({
        harnessId: 'codex',
        command: expect.arrayContaining(['--model', 'native-model']),
      }),
    })
  )
  expect(JSON.parse(lines[0]!)).toMatchObject({
    harness: 'codex',
    model: 'native-model',
    status: 'connected',
  })
})
