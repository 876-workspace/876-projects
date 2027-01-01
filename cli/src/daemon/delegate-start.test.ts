import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createDelegateStarter } from './delegate-start.js'

const recipeMock = vi.hoisted(() => ({ buildLaunchRecipe: vi.fn() }))
const rexMock = vi.hoisted(() => ({ launchRexRecipe: vi.fn() }))

vi.mock('./launch-recipe.js', async (orig) => ({
  ...(await orig<typeof import('./launch-recipe.js')>()),
  buildLaunchRecipe: recipeMock.buildLaunchRecipe,
}))
vi.mock('./rex-recipe-launcher.js', () => ({
  launchRexRecipe: rexMock.launchRexRecipe,
}))

describe('a launch sent by another machine', () => {
  let home: string
  let finished: Set<string>
  let after: string[]
  let runtimeUpdate: ReturnType<typeof vi.fn>
  let api: never
  let starter: ReturnType<typeof createDelegateStarter>

  beforeEach(async () => {
    vi.clearAllMocks()
    home = await mkdtemp(join(tmpdir(), '876-delegate-start-'))
    finished = new Set()
    after = []
    runtimeUpdate = vi.fn(async () => ({ data: {}, error: null }))
    api = {
      organizationId: 'org_test',
      projects: {
        delivery: {
          executions: {
            retrieve: vi.fn(async (_org: string, id: string) => ({
              data: {
                id,
                parentExecutionId: 'agex_parent',
                finishedAt: finished.has(id) ? 200 : null,
              },
              error: null,
            })),
          },
          delegations: {
            list: vi.fn(async () => ({
              data: { data: [{ executionId: 'agex_child', after }] },
              error: null,
            })),
          },
          delegation: { runtimeUpdate },
        },
      },
    } as never
    recipeMock.buildLaunchRecipe.mockImplementation(async () => ({
      executionId: 'agex_child',
      label: 'agex_child',
      machine: 'foxy-boxy',
      runtime: 'rex',
      cwd: home,
      command: ['codex', 'exec'],
      envFile: join(home, 'env.json'),
      after,
      route: { harness: 'codex', model: '', effort: null, account: 'codex' },
      warnings: [],
      checks: [],
      advice: {},
    }))
    rexMock.launchRexRecipe.mockResolvedValue({
      blockRef: 'block:1',
      pid: 5,
      machineId: 'm2',
      bindingRecorded: true,
    })
    starter = createDelegateStarter({
      host: {
        homeDir: home,
        pathDirs: [],
        platform: 'linux',
        pathSeparator: ':',
      },
      machineLabel: async () => 'foxy-boxy',
      log: vi.fn(),
      pollMs: 5,
    })
  })

  afterEach(async () => {
    await starter.stop()
    await rm(home, { recursive: true, force: true })
  })

  const start = (fields: Record<string, unknown> = {}) =>
    starter.start(api, { executionId: 'agex_child', cwd: home, ...fields })

  it('runs the launch recipe with the rights and folder it was sent', async () => {
    const answer = await start({
      worktree: true,
      grants: ['issue.create'],
      capabilities: ['issue.read'],
    })
    expect(answer).toMatchObject({
      ok: true,
      state: 'running',
      machine: 'foxy-boxy',
      pid: 5,
    })
    expect(recipeMock.buildLaunchRecipe).toHaveBeenCalledWith(
      expect.objectContaining({
        executionId: 'agex_child',
        cwd: home,
        worktree: true,
        grants: ['issue.create'],
        capabilities: ['issue.read'],
      })
    )
  })

  it('refuses a folder it does not have and ends the execution', async () => {
    const cwd = join(home, 'missing')
    const answer = await start({ cwd })
    expect(answer).toMatchObject({
      ok: false,
      kind: 'workspace-missing',
      error: `Working directory ${cwd} does not exist on foxy-boxy.`,
    })
    expect(runtimeUpdate).toHaveBeenCalledWith(
      'org_test',
      'agex_child',
      expect.objectContaining({ runtimeStatus: 'startup_failed' })
    )
    expect(recipeMock.buildLaunchRecipe).not.toHaveBeenCalled()
  })

  it('answers queued while another worker runs, then starts one worker', async () => {
    after = ['agex_done', 'agex_first']
    finished.add('agex_done')
    expect(await start()).toMatchObject({
      ok: true,
      state: 'queued',
      queuedReason: 'waiting for agex_first',
    })
    expect(starter.waiting).toBe(1)
    expect(recipeMock.buildLaunchRecipe).not.toHaveBeenCalled()

    finished.add('agex_first')
    await vi.waitFor(() => expect(starter.waiting).toBe(0))
    expect(rexMock.launchRexRecipe).toHaveBeenCalledOnce()
  })

  it('starts nothing when the launch was canceled while it waited', async () => {
    after = ['agex_first']
    await start()
    finished.add('agex_child')
    await vi.waitFor(() => expect(starter.waiting).toBe(0))
    expect(recipeMock.buildLaunchRecipe).not.toHaveBeenCalled()
  })

  it('stops a start that still installs when it is canceled', async () => {
    recipeMock.buildLaunchRecipe.mockImplementationOnce(
      ({ signal }: { signal: AbortSignal }) =>
        new Promise<never>((_resolve, reject) =>
          signal.addEventListener('abort', () =>
            reject(new Error('The launch was canceled.'))
          )
        )
    )
    const answer = start()
    await vi.waitFor(() =>
      expect(recipeMock.buildLaunchRecipe).toHaveBeenCalled()
    )

    await expect(starter.cancel('agex_child')).resolves.toBe(true)
    await expect(answer).resolves.toMatchObject({ ok: false })
    expect(rexMock.launchRexRecipe).not.toHaveBeenCalled()
    // A worker that runs is for Rex to stop.
    await expect(starter.cancel('agex_child')).resolves.toBe(false)
  })

  it('ends a waiting launch when the daemon stops', async () => {
    after = ['agex_first']
    await start()
    await starter.stop()
    expect(runtimeUpdate).toHaveBeenCalledWith(
      'org_test',
      'agex_child',
      expect.objectContaining({
        endDetail: expect.stringContaining('stopped while this launch waited'),
      })
    )
    expect(recipeMock.buildLaunchRecipe).not.toHaveBeenCalled()
  })
})
