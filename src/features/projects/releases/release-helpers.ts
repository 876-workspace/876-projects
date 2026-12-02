import type {
  ChangeEntry,
  Deployment,
  Release,
  ReleaseDetail,
  ReleaseStatus,
  ReleaseUnit,
  ReleaseUnitConsumer,
} from '@876/projects/contracts'
import type { StatusTone } from '@/features/projects/status-tones'
import { formatDate } from '@/features/projects/format-date'

type BomEntry = NonNullable<Release['billOfMaterials']>[number]
type DeploymentEnvironment = Deployment['environment']
type DeploymentEdition = Deployment['edition']

export const RELEASE_STATUS_LABELS: Record<ReleaseStatus, string> = {
  draft: 'Draft',
  candidate: 'Candidate',
  released: 'Released',
  withdrawn: 'Withdrawn',
}

export function releaseStatusTone(status: ReleaseStatus): StatusTone {
  if (status === 'released') return 'positive'
  if (status === 'candidate') return 'info'
  if (status === 'withdrawn') return 'warning'
  return 'neutral'
}

export const READINESS_CHECK_LABELS: Record<string, string> = {
  changes: 'Unreleased changes',
  issues: 'Linked Issues open',
  verification: 'Checks on the candidate commit',
  findings: 'Open review findings',
  docs: 'Documentation gaps on changed paths',
  standards: 'Shared rules check',
  notes: 'Notes awaiting approval',
  migrations: 'Migrations in this release',
  freeze: 'Deploy freeze',
}

export interface ReadinessCheckItem {
  key: string
  status: 'pass' | 'advisory' | 'blocking'
  detail?: string | null
  href?: string | null
}

export interface ReleaseReadiness {
  state: 'ready' | 'advisory' | 'blocking'
  advisories: number
  blocking: number
  items: ReadinessCheckItem[]
}

export function formatReadinessSummary(readiness: ReleaseReadiness): string {
  if (readiness.blocking > 0) return `${readiness.blocking} blocking`
  if (readiness.advisories > 0) return `${readiness.advisories} advisories`
  return 'Ready'
}

export function readinessTone(readiness: ReleaseReadiness): StatusTone {
  if (readiness.blocking > 0) return 'negative'
  if (readiness.advisories > 0) return 'warning'
  return 'positive'
}

export interface DeployFreezeInfo {
  until: string
  reason: string
  scope?: string | null
}

export function formatFreezeBanner(freeze: DeployFreezeInfo): string {
  return `Deploys frozen until ${freeze.until}: ${freeze.reason}`
}

export interface SmokeCheckInfo {
  status: 'passed' | 'failed'
  url?: string | null
  durationMs?: number | null
}

export interface ShippedState {
  kind: 'shipped' | 'staging' | 'waiting' | 'unreleased'
  unit?: string
  version?: string
  href?: string
}

export function formatShippedState(
  state: ShippedState,
  surface: 'issue' | 'docs' = 'issue'
): string {
  if (state.kind === 'shipped' && state.unit && state.version) {
    return `Shipped in ${state.unit} ${state.version}`
  }
  if (state.kind === 'staging') {
    return 'In staging'
  }
  return surface === 'docs' ? 'Merged, not released' : 'Waiting for release'
}

export function deriveShippedStateFromRelease(
  release: Pick<Release, 'id' | 'projectId' | 'status' | 'version'>,
  deployments: readonly Pick<Deployment, 'environment' | 'status'>[],
  unitLabel: string
): ShippedState {
  const succeededProd = deployments.some(
    (d) => d.environment === 'production' && d.status === 'succeeded'
  )
  const href = `/projects/${encodeURIComponent(release.projectId)}/releases/${encodeURIComponent(release.id)}`
  if (release.status === 'released' && succeededProd) {
    return { kind: 'shipped', unit: unitLabel, version: release.version, href }
  }
  const succeededStaging = deployments.some(
    (d) => d.environment === 'staging' && d.status === 'succeeded'
  )
  if (succeededStaging) {
    return { kind: 'staging', unit: unitLabel, version: release.version, href }
  }
  return { kind: 'waiting', unit: unitLabel, version: release.version, href }
}

export function unitDisplayName(
  unit: Pick<ReleaseUnit, 'id' | 'packageName' | 'tagPrefix' | 'sourcePath'> & {
    name?: string | null
  }
): string {
  if (unit.name?.trim()) return unit.name.trim()
  if (unit.packageName?.trim()) return unit.packageName.trim()
  const cleanedPrefix = unit.tagPrefix.replace(/[-/]+$/, '').trim()
  if (cleanedPrefix) return cleanedPrefix
  if (unit.sourcePath?.trim()) return unit.sourcePath.trim()
  return unit.id
}

export function deriveReleaseMigrations(
  release: Pick<Release, 'artifact'>,
  changeEntries: readonly Pick<ChangeEntry, 'migration'>[]
): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of release.artifact?.migrations ?? []) {
    if (item && !seen.has(item)) {
      seen.add(item)
      result.push(item)
    }
  }
  for (const entry of changeEntries) {
    if (entry.migration && !seen.has(entry.migration)) {
      seen.add(entry.migration)
      result.push(entry.migration)
    }
  }
  return result
}

export function deriveHotfixCommitsNotOnMain(
  release: Pick<Release, 'standardsSnapshot'> & {
    hotfixCommitsNotOnMain?: number | null
  }
): number | null {
  if (
    typeof release.hotfixCommitsNotOnMain === 'number' &&
    release.hotfixCommitsNotOnMain > 0
  ) {
    return release.hotfixCommitsNotOnMain
  }
  const snapValue = release.standardsSnapshot?.hotfixCommitsNotOnMain
  if (typeof snapValue === 'number' && snapValue > 0) return snapValue
  return null
}

export function formatVerifyCommand(
  unitLabel: string,
  version: string
): string {
  return `eight76 release verify ${unitLabel} ${version}`
}

export function formatReleaseDate(timestamp: number | null | undefined): string {
  if (timestamp === null || timestamp === undefined) return '—'
  return formatDate(timestamp)
}

export interface ReleaseComparePackageDiff {
  package: string
  fromVersion: string | null
  toVersion: string | null
  source: 'workspace' | 'registry'
}

export interface ReleaseCompareData {
  unit: string
  from: string
  to: string
  changes: ChangeEntry[]
  breaking: ChangeEntry[]
  migrations: string[]
  packages: ReleaseComparePackageDiff[]
}

export function buildReleaseCompareData(
  unit: string,
  fromRelease: ReleaseDetail,
  toRelease: ReleaseDetail
): ReleaseCompareData {
  const fromIds = new Set(fromRelease.changeEntries.map((entry) => entry.id))
  const changes = toRelease.changeEntries.filter(
    (entry) => !fromIds.has(entry.id)
  )
  const breaking = changes.filter((entry) => entry.breaking)
  const fromMigrations = new Set(
    deriveReleaseMigrations(fromRelease, fromRelease.changeEntries)
  )
  const migrations = deriveReleaseMigrations(
    toRelease,
    toRelease.changeEntries
  ).filter((item) => !fromMigrations.has(item))

  const fromBom = new Map<string, BomEntry>()
  for (const item of fromRelease.billOfMaterials ?? []) {
    fromBom.set(item.package, item)
  }
  const toBom = new Map<string, BomEntry>()
  for (const item of toRelease.billOfMaterials ?? []) {
    toBom.set(item.package, item)
  }
  const allPackages = new Set<string>([...fromBom.keys(), ...toBom.keys()])
  const packages: ReleaseComparePackageDiff[] = []
  for (const pkg of [...allPackages].sort()) {
    const before = fromBom.get(pkg)
    const after = toBom.get(pkg)
    if (before?.version === after?.version && before?.source === after?.source) {
      continue
    }
    packages.push({
      package: pkg,
      fromVersion: before?.version ?? null,
      toVersion: after?.version ?? null,
      source: after?.source ?? before?.source ?? 'registry',
    })
  }

  return {
    unit,
    from: fromRelease.version,
    to: toRelease.version,
    changes,
    breaking,
    migrations,
    packages,
  }
}

export interface UnitConsumerImpactRow extends ReleaseUnitConsumer {
  projectName?: string
  environment?: DeploymentEnvironment
  edition?: DeploymentEdition
  source?: 'workspace' | 'registry'
}

export interface ShippedReportRow {
  releaseId: string
  projectId: string
  projectName: string
  unitId: string
  unitName: string
  version: string
  edition: DeploymentEdition | null
  shippedAt: number
  providerUrl: string | null
}

export async function readApiJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T
  } catch {
    return null
  }
}
