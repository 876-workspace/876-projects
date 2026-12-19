import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { runInRex } from '../runtimes/rex-runner.js'
import { launchRexRecipe, RexUnavailableError } from './rex-recipe-launcher.js'

const runInRexMock = vi.hoisted(() => vi.fn())
const machineIdMock = vi.hoisted(() => vi.fn(async () => 'machine_fixture'))

vi.mock('../runtimes/rex-runner.js', () => ({ runInRex: runInRexMock }))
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
    })
  })

  it('fails with the --runtime none fallback and removes the env file when Rex is unavailable', async () => {
    home = await mkdtemp(join(tmpdir(), 'rex-recipe-'))
    const envFile = join(home, 'env.json')
    await writeFile(envFile, JSON.stringify({ PROJECTS_BRIEF_ID: 'brief_fixture' }))
    runInRexMock.mockRejectedValue(new Error('Rex server is not running'))

    const launch = launchRexRecipe({
      projects: { delivery: { delegation: { runtimeUpdate: vi.fn() } } } as never,
      organizationId: 'org_fixture',
      homeDir: home,
      executionId: 'agex_fixture',
      label: 'label_fixture',
      cwd: home,
      command: ['codex', 'exec'],
      envFile,
    })
    await expect(launch).rejects.toThrow(RexUnavailableError)
    await expect(launch).rejects.toThrow('--runtime none')
    await expect(readFile(envFile, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
