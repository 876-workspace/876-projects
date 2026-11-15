import {
  mkdir,
  mkdtemp,
  readFile,
  stat,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  findHarnessPid,
  formatNativeRef,
  hasT3Ancestor,
  isT3ServeProcess,
  parseNativeRef,
  parseParentSession,
  processStartTime,
  readMachineId,
  readT3EnvThreadRef,
  registerPid,
  readPidEntry,
  removePidEntry,
  resolveAncestorEntry,
  resolveLineage,
  pidRegistryDir,
  type ProcessIO,
  type PidEntry,
} from './agent-lineage.js'

const dirs: string[] = []
async function home() {
  const dir = await mkdtemp(join(tmpdir(), 'lineage-'))
  dirs.push(dir)
  return dir
}
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})
function fakeProcess(name = 'codex', start = '123'): ProcessIO {
  return {
    platform: 'linux',
    exec: async () => '',
    readFile: async (path) => {
      if (path === '/proc/42/stat')
        return `42 (${name}) S 1 ${Array(17).fill('0').join(' ')} ${start}`
      if (path === '/proc/42/cmdline')
        return 'node\0/usr/lib/node_modules/@openai/codex/bin/codex.js\0exec'
      throw new Error('process gone')
    },
  }
}
function entry(): PidEntry {
  return {
    pid: 42,
    startTime: '123',
    harness: 'codex',
    nativeSessionId: 'native',
    nativeRef: 'codex:native',
    executionId: 'agex_parent',
    cwd: '/tmp',
    registeredAt: 1,
  }
}
describe('native lineage', () => {
  it('round trips references and rejects malformed identities', () => {
    const ref = {
      harness: 'claude-code' as const,
      nativeSessionId: 'uuid',
      agentId: 'agent',
    }
    expect(parseNativeRef(formatNativeRef(ref))).toEqual(ref)
    for (const bad of [
      'codex:',
      'unknown:id',
      'codex:id#',
      'codex:a b',
      'codex:id#x#y',
    ])
      expect(parseNativeRef(bad)).toBeNull()
    expect(parseParentSession('agex_parent')).toEqual({
      executionId: 'agex_parent',
    })
    expect(parseParentSession('codex:native')).toEqual({
      nativeRef: { harness: 'codex', nativeSessionId: 'native' },
    })
    expect(parseParentSession(undefined)).toBeNull()
    expect(parseParentSession('agex_')).toBeNull()
  })
  it.each(['codex', 'codex-bin-1.4.9', 'node'])(
    'finds %s including node-hosted package bins',
    async (name) => {
      expect(await findHarnessPid('codex', 42, fakeProcess(name))).toBe(42)
      expect(await findHarnessPid('gemini', 42, fakeProcess(name))).toBeNull()
    }
  )
  it('writes private atomic entries and removes stale or deleted registrations', async () => {
    const dir = await home()
    await registerPid(dir, entry())
    expect(
      (await stat(join(pidRegistryDir(dir), '42.json'))).mode & 0o777
    ).toBe(0o600)
    expect(await readdir(pidRegistryDir(dir))).toEqual(['42.json'])
    expect(await readPidEntry(dir, 42, fakeProcess())).toEqual(entry())
    expect(await readPidEntry(dir, 42, fakeProcess('codex', '124'))).toBeNull()
    expect(await readdir(pidRegistryDir(dir))).toEqual([])
    await registerPid(dir, entry())
    await removePidEntry(dir, 42)
    expect(await readPidEntry(dir, 42, fakeProcess())).toBeNull()
  })
  it('resolves managed then env then ancestry and rejects self references', async () => {
    const dir = await home()
    await registerPid(dir, entry())
    const io = fakeProcess()
    expect(await resolveAncestorEntry(dir, { startPid: 42 }, io)).toEqual(
      entry()
    )
    expect(
      await resolveAncestorEntry(dir, { startPid: 42, excludePid: 42 }, io)
    ).toBeNull()
    const opts = {
      homeDir: dir,
      env: {
        PROJECTS_EXECUTION_ID: 'agex_managed',
        PROJECTS_PARENT_SESSION: 'codex:native',
        PROJECTS_BRIEF_ID: 'brief',
      },
    }
    expect(await resolveLineage(opts, io)).toEqual({
      kind: 'managed',
      executionId: 'agex_managed',
      briefId: 'brief',
    })
    expect(
      await resolveLineage(
        { ...opts, env: { PROJECTS_PARENT_SESSION: 'agex_parent' } },
        io
      )
    ).toEqual({
      kind: 'parent',
      parent: { executionId: 'agex_parent' },
      source: 'env',
    })
    expect(
      await resolveLineage(
        {
          ...opts,
          env: { PROJECTS_PARENT_SESSION: 'codex:native' },
          selfNativeRef: 'codex:native',
          selfHarnessPid: 42,
        },
        io
      )
    ).toEqual({ kind: 'none' })
  })
  it('reads the live Linux process start time', async () => {
    if (process.platform === 'linux')
      expect(await processStartTime(process.pid)).toMatch(/^\d+$/)
  })
  it('reads valid machine ids, T3 env thread refs, and T3 server ancestry', async () => {
    const dir = await home()
    expect(await readMachineId(dir)).toBeNull()
    await mkdir(join(dir, '.876'), { recursive: true })
    await writeFile(join(dir, '.876', 'machine-id'), 'not-a-uuid\n')
    expect(await readMachineId(dir)).toBeNull()
    const uuid = '11111111-2222-3333-4444-555555555555'
    await writeFile(join(dir, '.876', 'machine-id'), `${uuid}\n`)
    expect(await readMachineId(dir)).toBe(uuid)

    expect(readT3EnvThreadRef({ T3_THREAD_ID: ' thr_a ' })).toBe('thr_a')
    expect(readT3EnvThreadRef({ T3CODE_THREAD_ID: 'thr_b' })).toBe('thr_b')
    expect(readT3EnvThreadRef({})).toBeUndefined()

    expect(isT3ServeProcess({ name: 't3', args: ['t3', 'serve'] })).toBe(true)
    expect(
      isT3ServeProcess({ name: 'node', args: ['node', '/usr/lib/t3.mjs'] })
    ).toBe(true)
    expect(
      isT3ServeProcess({ name: 't3-resource-monitor', args: ['t3-resource-monitor'] })
    ).toBe(false)

    const procRoot = join(dir, 'proc')
    await mkdir(join(procRoot, '10'), { recursive: true })
    await mkdir(join(procRoot, '20'), { recursive: true })
    await writeFile(join(procRoot, '20', 'stat'), '20 (claude) S 10 0 0')
    await writeFile(join(procRoot, '20', 'cmdline'), 'claude\0')
    await writeFile(join(procRoot, '10', 'stat'), '10 (node) S 1 0 0')
    await writeFile(join(procRoot, '10', 'cmdline'), 'node\0/opt/t3.mjs\0')
    expect(await hasT3Ancestor(20, { root: procRoot, platform: 'linux' })).toBe(
      true
    )
    expect(await hasT3Ancestor(10, { root: procRoot, platform: 'linux' })).toBe(
      false
    )
  })
})
