import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { GuardHarness } from './adapters/types'
import type { CertifyReport } from './certify'
import { brokerDataDir } from './ipc'

/**
 * Capability registry (§6): harness capability records generated from
 * conformance runs — never hand-written claims — and HMAC-signed with
 * the host registry key. Tampered or unsigned records load as
 * uncertified; unknown versions stay L1.
 */
export type CapabilityRecord = {
  harness: GuardHarness
  versionRange: string
  guard: Record<string, unknown>
  todo: { tool: string | null; mirror: string }
  level: 'L2' | 'L1' | 'L0'
  certifiedAt: number
  suiteVersion: string
  provenance: string
}

export type SignedCapabilityRecord = {
  record: CapabilityRecord
  signature: string
}

export function capabilityFromCertify(report: CertifyReport): CapabilityRecord {
  const capability = report.capability as {
    guard?: Record<string, unknown>
    todo?: { tool?: string | null; mirror?: string }
  }
  return {
    harness: report.harness,
    versionRange: report.harnessVersion ?? 'unclaimed',
    guard: capability.guard ?? {},
    todo: {
      tool: capability.todo?.tool ?? null,
      mirror: capability.todo?.mirror ?? 'none',
    },
    level: report.level,
    certifiedAt: report.certifiedAt,
    suiteVersion: report.suiteVersion,
    provenance: report.runtime,
  }
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(value)
}

async function loadOrCreateRegistryKey(dataDir: string): Promise<Buffer> {
  const path = join(dataDir, 'registry-key')
  try {
    const raw = await readFile(path)
    if (raw.length >= 32) return raw
  } catch {
    // Generate below.
  }
  const key = randomBytes(32)
  await mkdir(dataDir, { recursive: true })
  await writeFile(path, key, { mode: 0o600 })
  return key
}

export async function saveCapabilityRecord(
  dataDir: string,
  record: CapabilityRecord
): Promise<SignedCapabilityRecord> {
  const key = await loadOrCreateRegistryKey(dataDir)
  const body = canonicalJson(record)
  const signature = createHmac('sha256', key).update(body).digest('hex')
  const signed: SignedCapabilityRecord = { record, signature }
  const dir = join(dataDir, 'capabilities')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, `${record.harness}.json`), JSON.stringify(signed))
  return signed
}

export type LoadedCapability =
  | { harness: string; status: 'certified'; record: CapabilityRecord }
  | { harness: string; status: 'tampered' | 'unparseable' }

export async function loadCapabilityRecords(
  dataDir: string
): Promise<LoadedCapability[]> {
  const key = await loadOrCreateRegistryKey(dataDir)
  let entries: string[] = []
  try {
    entries = await readdir(join(dataDir, 'capabilities'))
  } catch {
    return []
  }
  const loaded: LoadedCapability[] = []
  for (const entry of entries) {
    if (!entry.endsWith('.json')) continue
    const harness = entry.slice(0, -'.json'.length)
    try {
      const raw = await readFile(join(dataDir, 'capabilities', entry), 'utf8')
      const signed = JSON.parse(raw) as Partial<SignedCapabilityRecord>
      if (
        !signed.record ||
        typeof signed.signature !== 'string' ||
        signed.record.harness !== harness
      ) {
        loaded.push({ harness, status: 'unparseable' })
        continue
      }
      const expected = createHmac('sha256', key)
        .update(canonicalJson(signed.record))
        .digest()
      const actual = Buffer.from(signed.signature, 'hex')
      if (
        actual.length !== expected.length ||
        !timingSafeEqual(actual, expected)
      ) {
        loaded.push({ harness, status: 'tampered' })
        continue
      }
      loaded.push({ harness, status: 'certified', record: signed.record })
    } catch {
      loaded.push({ harness, status: 'unparseable' })
    }
  }
  return loaded.sort((a, b) => a.harness.localeCompare(b.harness))
}

/** Level for a harness, defaulting unknown/uncertified to L1 (§3.2). */
export function certifiedLevel(
  loaded: LoadedCapability[],
  harness: string
): 'L2' | 'L1' | 'L0' {
  const entry = loaded.find((item) => item.harness === harness)
  if (!entry || entry.status !== 'certified') return 'L1'
  return entry.record.level
}

export function registryDataDir(homeDir: string): string {
  return brokerDataDir(homeDir)
}
