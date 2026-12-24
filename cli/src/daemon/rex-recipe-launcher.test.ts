import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RexLaunchError, runInRex } from '../runtimes/rex-runner.js'
import {
  launchRexRecipe,
  recordRexBinding,
  startRexRecipe,
} from './rex-recipe-launcher.js'

const runInRexMock = vi.hoisted(() => vi.fn())
const machineIdMock = vi.hoisted(() => vi.fn(async () => 'machine_fixture'))

vi.mock('../runtimes/rex-runner.js', async (orig) => ({
  ...(await orig<typeof import('../runtimes/rex-runner.js')>()),
  runInRex: runInRexMock,
}))
vi.mock('./machine.js', () => ({
  machineConfig: async () => ({ label: 'fixture', role: 'agents', roots: [] }),
  machineId: machineIdMock,
}))

describe('launchRexRecipe', () => {
  let home: string

  afterEach(async () => {
    runInRexMock.mockReset()
    if (home) await rm(home, { recursive: true, force: true })
    home = ''
  })

  it('passes the recipe fields to Rex, removes its env file, and records the binding', async () => {
    home = await mkdtemp(join(tmpdir(), 'rex-recipe-'))
    const envFile = join(home, 'env.json')
    await writeFile(envFile, JSON.stringify({ PROJECTS_BRIEF_ID: 'brief_fixture' }), {
      mode: 0o600,
    })
    const runtimeUpdate = vi.fn(async () => ({
      data: { updated: true },
      error: null,
    }))
    runInRexMock.mockResolvedValue({ blockRef: 'block:rex_1', pid: 4321 })

    const result = await launchRexRecipe({
      projects: { delivery: { delegation: { runtimeUpdate } } } as never,
      organizationId: 'org_fixture',
      homeDir: home,
      executionId: 'agex_fixture',
      label: 'label_fixture',
      cwd: home,
      command: ['codex', 'exec'],
      envFile,
      after: ['agex_dependency'],
    })

    expect(runInRex).toHaveBeenCalledWith(
      {
        executionId: 'agex_fixture',
        label: 'label_fixture',
        cwd: home,
        command: ['codex', 'exec'],
        env: { PROJECTS_BRIEF_ID: 'brief_fixture' },
        after: ['agex_dependency'],
        homeDir: home,
      },
      expect.anything()
    )
    await expect(readFile(envFile, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    expect(runtimeUpdate).toHaveBeenCalledWith(
      'org_fixture',
      'agex_fixture',
      {
        provider: 'rex',
        authority: 'projects',
        runtimeStatus: 'running',
        threadRef: 'block:rex_1',
        pid: 4321,
        machineId: 'machine_fixture',
        metadata: { rexRef: 'block:rex_1' },
      }
    )
    expect(result).toEqual({
      blockRef: 'block:rex_1',
      pid: 4321,
      machineId: 'machine_fixture',
      bindingRecorded: true,
    })
  })

  it('passes a typed Rex failure through, hint only for rex-unavailable, and removes the env file', async () => {
    home = await mkdtemp(join(tmpdir(), 'rex-recipe-'))
    const envFile = join(home, 'env.json')
    await writeFile(envFile, JSON.stringify({ PROJECTS_BRIEF_ID: 'brief_fixture' }))
    runInRexMock.mockRejectedValue(
      new RexLaunchError('rex-unavailable', 'Rex is unavailable: Rex server is not running')
    )

    const runtimeUpdate = vi.fn(async () => ({ data: { updated: true }, error: null }))
    const launch = launchRexRecipe({
      projects: { delivery: { delegation: { runtimeUpdate } } } as never,
      organizationId: 'org_fixture',
      homeDir: home,
      executionId: 'agex_fixture',
      label: 'label_fixture',
      cwd: home,
      command: ['codex', 'exec'],
      envFile,
    })
    const error = await launch.catch((caught: unknown) => caught)
    expect(runtimeUpdate).toHaveBeenCalledWith('org_fixture', 'agex_fixture', expect.objectContaining({
      runtimeStatus: 'startup_failed', endReason: 'startup-failed', endDetail: 'rex-unavailable: Rex is unavailable: Rex server is not running',
    }))
    expect(error).toBeInstanceOf(RexLaunchError)
    expect(error).toMatchObject({
      kind: 'rex-unavailable',
      message: 'Rex is unavailable: Rex server is not running',
      hint: 'Rex is unavailable: Rex server is not running Install or start Rex, then run `rex server run`. Run `eight76 doctor` to check the setup.',
    })
    expect(new RexLaunchError('rex-incompatible', 'Unsupported').hint).toBe('Unsupported')
    await expect(readFile(envFile, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  describe('recording the binding', () => {
    const base = (runtimeUpdate: ReturnType<typeof vi.fn>, sleep = vi.fn(async () => undefined)) => ({
      projects: { delivery: { delegation: { runtimeUpdate } } } as never,
      organizationId: 'org_fixture',
      homeDir: '/unused',
      executionId: 'agex_fixture',
      blockRef: 'block:rex_1',
      pid: 4321,
      sleep,
    })

    it('retries with backoff and succeeds when a later attempt works', async () => {
      const runtimeUpdate = vi
        .fn()
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValueOnce({ data: null, error: { message: 'busy' } })
        .mockResolvedValueOnce({ data: { updated: true }, error: null })
      const sleep = vi.fn(async () => undefined)
      const result = await recordRexBinding(base(runtimeUpdate, sleep))
      expect(result).toEqual({ machineId: 'machine_fixture', bindingRecorded: true })
      expect(runtimeUpdate).toHaveBeenCalledTimes(3)
      expect(sleep.mock.calls).toEqual([[500], [2000]])
    })

    it('reports a pending binding instead of throwing when every attempt fails', async () => {
      const runtimeUpdate = vi.fn(async () => ({ data: null, error: { message: 'Projects is down' } }))
      const sleep = vi.fn(async () => undefined)
      const result = await recordRexBinding(base(runtimeUpdate as never, sleep))
      expect(result).toEqual({
        machineId: 'machine_fixture',
        bindingRecorded: false,
        error: 'Projects is down',
      })
      expect(runtimeUpdate).toHaveBeenCalledTimes(4)
      expect(sleep.mock.calls).toEqual([[500], [2000], [5000]])
    })

    it('launchRexRecipe returns bindingRecorded false and does not throw after Rex started', async () => {
      home = await mkdtemp(join(tmpdir(), 'rex-recipe-'))
      const envFile = join(home, 'env.json')
      await writeFile(envFile, JSON.stringify({ PROJECTS_BRIEF_ID: 'brief_fixture' }))
      const runtimeUpdate = vi.fn(async () => {
        throw new Error('runtime update failed')
      })
      runInRexMock.mockResolvedValue({ blockRef: 'block:rex_1', pid: 4321 })

      const result = await launchRexRecipe({
        projects: { delivery: { delegation: { runtimeUpdate } } } as never,
        organizationId: 'org_fixture',
        homeDir: home,
        executionId: 'agex_fixture',
        label: 'label_fixture',
        cwd: home,
        command: ['codex', 'exec'],
        envFile,
        retryDelaysMs: [0, 0, 0],
      })

      expect(result).toEqual({
        blockRef: 'block:rex_1',
        pid: 4321,
        machineId: 'machine_fixture',
        bindingRecorded: false,
        bindingError: 'runtime update failed',
      })
      expect(runtimeUpdate).toHaveBeenCalledTimes(4)
      expect(runInRex).toHaveBeenCalledOnce()
      await expect(readFile(envFile, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    })
  })

  it('reports invalid env JSON as environment-invalid and removes the file', async () => {
    home = await mkdtemp(join(tmpdir(), 'rex-recipe-'))
    const envFile = join(home, 'env.json')
    await writeFile(envFile, '{not valid json')

    const start = startRexRecipe({
      homeDir: home,
      executionId: 'agex_fixture',
      label: 'label_fixture',
      cwd: home,
      command: ['codex', 'exec'],
      envFile,
    })

    const error = await start.catch((caught: unknown) => caught)
    expect(error).toMatchObject({ kind: 'environment-invalid' })
    expect(runInRex).not.toHaveBeenCalled()
    await expect(readFile(envFile, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
