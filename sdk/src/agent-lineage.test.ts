import { mkdtemp, readFile, stat, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  findHarnessPid,
  formatNativeRef,
  parseNativeRef,
  parseParentSession,
  processStartTime,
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
})
