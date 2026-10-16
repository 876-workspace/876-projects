import { mkdtemp, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  loadBindings,
  loadObserverCredential,
  deleteObserverCredential,
  parseBinding,
  pruneObserverCredentials,
  saveBinding,
  saveObserverCredential,
} from './bindings'

const BINDING = {
  organizationId: 'org_1',
  projectId: 'prj_1',
  runId: 'imprun_1',
  executionId: 'agex_1',
  harnessSessionId: 'hses_1',
  harnessKey: 'codex',
  nativeSessionId: 'native_1',
  observerId: 'rtobs_1',
  observerIncarnation: 'inc_1',
  capabilityRevision: 7,
}

describe('binding store', () => {
  it('round-trips bindings and merges by native session', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'live-bindings-'))
    await saveBinding(dataDir, { ...BINDING, observerCommand: ['sleep', '60'] })
    await saveBinding(dataDir, {
      ...BINDING,
      nativeSessionId: 'native_2',
      executionId: 'agex_2',
    })
    const bindings = await loadBindings(dataDir)
    expect(bindings.size).toBe(2)
    expect(bindings.get('native_1')?.observerCommand).toEqual(['sleep', '60'])
    // Re-saving the same session replaces, never duplicates.
    await saveBinding(dataDir, BINDING)
    expect((await loadBindings(dataDir)).size).toBe(2)
  })

  it('returns empty maps for missing stores and skips invalid entries', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'live-bindings-'))
    await expect(loadBindings(dataDir)).resolves.toEqual(new Map())
    await saveBinding(dataDir, BINDING)
    // Corrupt the file with an invalid sibling via raw write.
    const { writeFile } = await import('node:fs/promises')
    await writeFile(
      join(dataDir, 'bindings.json'),
      JSON.stringify({ bindings: [{ nope: true }, BINDING] })
    )
    const bindings = await loadBindings(dataDir)
    expect([...bindings.keys()]).toEqual(['native_1'])
  })
})

describe('parseBinding', () => {
  it('accepts complete bindings and rejects fragments', () => {
    expect(parseBinding(BINDING)).toEqual(BINDING)
    expect(() => parseBinding({ ...BINDING, executionId: undefined })).toThrow(
      'invalid broker binding'
    )
    expect(() =>
      parseBinding({ ...BINDING, observerCommand: 'not-an-array' })
    ).toThrow('invalid broker binding')
    expect(() => parseBinding(null)).toThrow('invalid broker binding')
  })
})

describe('observer credential store', () => {
  it('stores credentials owner-only and apart from bindings', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'live-bindings-'))
    await saveObserverCredential(dataDir, 'rtobs_1', 'secret-token')
    await expect(loadObserverCredential(dataDir, 'rtobs_1')).resolves.toBe(
      'secret-token'
    )
    await expect(loadObserverCredential(dataDir, 'rtobs_x')).resolves.toBeNull()
    const mode = (await stat(join(dataDir, 'observer-credentials.json'))).mode
    // eslint-disable-next-line no-bitwise
    expect(mode & 0o777).toBe(0o600)
  })

  it('removes superseded credentials without exposing another observer token', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'live-bindings-'))
    await saveObserverCredential(dataDir, 'rtobs_1', 'old-token')
    await saveObserverCredential(dataDir, 'rtobs_2', 'other-token')
    await deleteObserverCredential(dataDir, 'rtobs_1')
    await expect(loadObserverCredential(dataDir, 'rtobs_1')).resolves.toBeNull()
    await expect(loadObserverCredential(dataDir, 'rtobs_2')).resolves.toBe(
      'other-token'
    )
    await deleteObserverCredential(dataDir, 'rtobs_2')
    await expect(
      stat(join(dataDir, 'observer-credentials.json'))
    ).rejects.toThrow()
  })

  it('cleans orphaned credentials after a broker restart', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'live-bindings-'))
    await saveObserverCredential(dataDir, 'rtobs_active', 'active-token')
    await saveObserverCredential(dataDir, 'rtobs_orphan', 'orphan-token')
    await pruneObserverCredentials(dataDir, new Set(['rtobs_active']))
    await expect(loadObserverCredential(dataDir, 'rtobs_active')).resolves.toBe(
      'active-token'
    )
    await expect(
      loadObserverCredential(dataDir, 'rtobs_orphan')
    ).resolves.toBeNull()
  })
})
