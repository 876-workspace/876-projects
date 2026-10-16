import { chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { BrokerBinding } from './broker'

export type StoredBinding = BrokerBinding & {
  /** Observer child argv (command first), recorded by the attach flow. */
  observerCommand?: string[]
  hostPid?: number
  hostStartedAt?: string
  hostComm?: string
  hostIdentity?: string
  harnessVersion?: string | null
  credentialExpiresAt?: number
}

function isStoredBinding(value: unknown): value is StoredBinding {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  const required = [
    'organizationId',
    'projectId',
    'runId',
    'executionId',
    'harnessSessionId',
    'harnessKey',
    'nativeSessionId',
    'observerId',
    'observerIncarnation',
  ]
  if (
    !required.every(
      (field) => typeof record[field] === 'string' && record[field]
    )
  )
    return false
  if (typeof record['capabilityRevision'] !== 'number') return false
  if (
    record['credentialExpiresAt'] !== undefined &&
    (typeof record['credentialExpiresAt'] !== 'number' ||
      !Number.isSafeInteger(record['credentialExpiresAt']))
  )
    return false
  if (
    record['hostPid'] !== undefined &&
    (typeof record['hostPid'] !== 'number' ||
      !Number.isSafeInteger(record['hostPid']) ||
      record['hostPid'] <= 1)
  )
    return false
  for (const field of ['hostStartedAt', 'hostComm', 'hostIdentity'])
    if (record[field] !== undefined && typeof record[field] !== 'string')
      return false
  if (
    record['harnessVersion'] !== undefined &&
    record['harnessVersion'] !== null &&
    typeof record['harnessVersion'] !== 'string'
  )
    return false
  if (
    record['observerCommand'] !== undefined &&
    (!Array.isArray(record['observerCommand']) ||
      !record['observerCommand'].every((entry) => typeof entry === 'string'))
  )
    return false
  return true
}

/** Parse and validate an attach-flow binding (throws on invalid). */
export function parseBinding(value: unknown): StoredBinding {
  if (!isStoredBinding(value)) throw new Error('invalid broker binding')
  return value
}

export async function loadBindings(
  dataDir: string
): Promise<Map<string, StoredBinding>> {
  const bindings = new Map<string, StoredBinding>()
  try {
    const raw = await readFile(join(dataDir, 'bindings.json'), 'utf8')
    const parsed = JSON.parse(raw) as { bindings?: unknown[] }
    for (const entry of parsed.bindings ?? []) {
      if (isStoredBinding(entry)) bindings.set(entry.nativeSessionId, entry)
    }
  } catch {
    // No bindings yet.
  }
  return bindings
}

export async function saveBinding(
  dataDir: string,
  binding: StoredBinding
): Promise<void> {
  const bindings = await loadBindings(dataDir)
  bindings.set(binding.nativeSessionId, binding)
  await mkdir(dataDir, { recursive: true })
  await writeFile(
    join(dataDir, 'bindings.json'),
    JSON.stringify({ bindings: [...bindings.values()] }, null, 2)
  )
}

export async function deleteBinding(
  dataDir: string,
  nativeSessionId: string
): Promise<void> {
  const bindings = await loadBindings(dataDir)
  if (!bindings.delete(nativeSessionId)) return
  await writeFile(
    join(dataDir, 'bindings.json'),
    JSON.stringify({ bindings: [...bindings.values()] }, null, 2)
  )
}

/**
 * Observer credentials live apart from bindings with owner-only permissions.
 * They are short-lived ingestion tokens, never logged or synced anywhere.
 */
export async function saveObserverCredential(
  dataDir: string,
  observerId: string,
  credential: string
): Promise<void> {
  await mkdir(dataDir, { recursive: true, mode: 0o700 })
  const path = join(dataDir, 'observer-credentials.json')
  let store: Record<string, string> = {}
  try {
    store = JSON.parse(await readFile(path, 'utf8')) as Record<string, string>
    if (typeof store !== 'object' || store === null) store = {}
  } catch {
    // Fresh store.
  }
  store[observerId] = credential
  await writeFile(path, JSON.stringify(store), { mode: 0o600 })
  await chmod(path, 0o600)
}

export async function deleteObserverCredential(
  dataDir: string,
  observerId: string
): Promise<void> {
  const path = join(dataDir, 'observer-credentials.json')
  let store: Record<string, string>
  try {
    store = JSON.parse(await readFile(path, 'utf8')) as Record<string, string>
  } catch {
    return
  }
  if (!Object.hasOwn(store, observerId)) return
  delete store[observerId]
  if (Object.keys(store).length === 0) {
    await rm(path, { force: true })
    return
  }
  await writeFile(path, JSON.stringify(store), { mode: 0o600 })
  await chmod(path, 0o600)
}

export async function pruneObserverCredentials(
  dataDir: string,
  activeObserverIds: ReadonlySet<string>
): Promise<void> {
  const path = join(dataDir, 'observer-credentials.json')
  let store: Record<string, string>
  try {
    store = JSON.parse(await readFile(path, 'utf8')) as Record<string, string>
  } catch {
    return
  }
  let removed = false
  for (const observerId of Object.keys(store))
    if (!activeObserverIds.has(observerId)) {
      delete store[observerId]
      removed = true
    }
  if (Object.keys(store).length === 0) {
    await rm(path, { force: true })
    return
  }
  if (!removed) return
  await writeFile(path, JSON.stringify(store), { mode: 0o600 })
  await chmod(path, 0o600)
}

export async function loadObserverCredential(
  dataDir: string,
  observerId: string
): Promise<string | null> {
  try {
    const raw = await readFile(
      join(dataDir, 'observer-credentials.json'),
      'utf8'
    )
    const store = JSON.parse(raw) as Record<string, unknown>
    const credential = store[observerId]
    return typeof credential === 'string' && credential ? credential : null
  } catch {
    return null
  }
}
