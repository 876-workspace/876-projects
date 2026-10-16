import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { GuardHarness } from './adapters/types'
import type { CertifyReport } from './certify'
import { L1_ONLY_HARNESSES } from './adapters/longtail'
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
  evidence: 'simulator-passed' | 'vendor-certified'
  vendorEvidence?: { source: string; artifactDigest: string }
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
    evidence: 'simulator-passed',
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
  if (
    record.evidence === 'vendor-certified' &&
    (!record.vendorEvidence?.source || !record.vendorEvidence.artifactDigest)
  )
    throw new Error('vendor certification requires external proof metadata')
  const key = await loadOrCreateRegistryKey(dataDir)
  const body = canonicalJson(record)
  const signature = createHmac('sha256', key).update(body).digest('hex')
  const signed: SignedCapabilityRecord = { record, signature }
  const dir = join(dataDir, 'capabilities')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, capabilityFileName(record)), JSON.stringify(signed))
  return signed
}

export type LoadedCapability =
  | {
      harness: string
      status: 'simulator-passed' | 'vendor-certified'
      record: CapabilityRecord
    }
  | { harness: string; status: 'tampered' | 'unparseable' }

function capabilityFileName(record: CapabilityRecord): string {
  const versionHash = createHash('sha256')
    .update(`${record.versionRange}:${record.evidence}`)
    .digest('hex')
    .slice(0, 16)
  return `${record.harness}-${versionHash}.json`
}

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
    const harness = entry
      .replace(/-[a-f0-9]{16}\.json$/, '')
      .replace(/\.json$/, '')
    try {
      const raw = await readFile(join(dataDir, 'capabilities', entry), 'utf8')
      const signed = JSON.parse(raw) as Partial<SignedCapabilityRecord>
      if (
        !signed.record ||
        typeof signed.signature !== 'string' ||
        signed.record.harness !== harness ||
        !['simulator-passed', 'vendor-certified'].includes(
          signed.record.evidence
        ) ||
        (signed.record.evidence === 'vendor-certified' &&
          (!signed.record.vendorEvidence?.source ||
            !signed.record.vendorEvidence.artifactDigest)) ||
        (entry !== capabilityFileName(signed.record) &&
          entry !== `${harness}.json`)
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
      loaded.push({
        harness,
        status: signed.record.evidence,
        record: signed.record,
      })
    } catch {
      loaded.push({ harness, status: 'unparseable' })
    }
  }
  return loaded.sort(
    (a, b) =>
      a.harness.localeCompare(b.harness) ||
      ('record' in a ? a.record.versionRange : '').localeCompare(
        'record' in b ? b.record.versionRange : ''
      )
  )
}

function numericVersion(version: string): number[] | null {
  if (!/^\d+\.\d+(?:\.\d+)?$/.test(version)) return null
  return version.split('.').map(Number)
}

function compareVersions(left: number[], right: number[]): number {
  for (let index = 0; index < 3; index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0)
    if (difference) return difference
  }
  return 0
}

export function isClaimedVersionRange(range: string): boolean {
  if (!range || range === 'unclaimed') return false
  if (!/[<>=\s]/.test(range)) return true
  const bounds = /^>=(\d+\.\d+(?:\.\d+)?) <(\d+\.\d+(?:\.\d+)?)$/.exec(range)
  if (!bounds) return false
  const minimum = numericVersion(bounds[1] ?? '')
  const maximum = numericVersion(bounds[2] ?? '')
  return Boolean(minimum && maximum && compareVersions(minimum, maximum) < 0)
}

function versionMatches(range: string, exactVersion: string): boolean {
  if (
    !exactVersion ||
    /[<>=\s]/.test(exactVersion) ||
    !isClaimedVersionRange(range)
  )
    return false
  if (range === exactVersion) return true
  const bounds = /^>=(\d+\.\d+(?:\.\d+)?) <(\d+\.\d+(?:\.\d+)?)$/.exec(range)
  const version = numericVersion(exactVersion)
  if (!bounds || !version) return false
  const minimum = numericVersion(bounds[1] ?? '')
  const maximum = numericVersion(bounds[2] ?? '')
  return Boolean(
    minimum &&
    maximum &&
    compareVersions(minimum, maximum) < 0 &&
    compareVersions(version, minimum) >= 0 &&
    compareVersions(version, maximum) < 0
  )
}

/** Resolve only a uniquely proven version; ambiguity never grants certification. */
export function resolveCapability(
  loaded: LoadedCapability[],
  harness: string,
  exactVersion: string | null
): CapabilityRecord | null {
  if (!exactVersion) return null
  const matches = loaded.flatMap((entry) =>
    entry.harness === harness &&
    entry.status === 'vendor-certified' &&
    versionMatches(entry.record.versionRange, exactVersion)
      ? [entry.record]
      : []
  )
  return matches.length === 1 ? (matches[0] ?? null) : null
}

/** Unknown versions remain L1; catalog-only harnesses remain L0. */
export function certifiedLevel(
  loaded: LoadedCapability[],
  harness: string,
  exactVersion: string | null
): 'L2' | 'L1' | 'L0' {
  if (harness in L1_ONLY_HARNESSES) return 'L0'
  return resolveCapability(loaded, harness, exactVersion)?.level ?? 'L1'
}

export function registryDataDir(homeDir: string): string {
  return brokerDataDir(homeDir)
}
