import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as deployments from './deployments.repository.js'
import * as repository from './release-intelligence.repository.js'
import * as unitsRepository from './release-units.repository.js'
import { compareReleaseVersions } from './release-versions.js'

type BomEntry = { package: string; version: string; source?: string }

export type BillDifference = {
  package: string
  change: 'added' | 'removed' | 'version-changed'
  from: string | null
  to: string | null
}

function parseBill(value: unknown): BomEntry[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const entry = item as Partial<BomEntry> | null
    return entry && typeof entry.package === 'string' &&
      typeof entry.version === 'string'
      ? [{ package: entry.package, version: entry.version }]
      : []
  })
}

/** Added, removed and version-changed packages between two bills of materials. */
export function diffBillOfMaterials(
  from: unknown,
  to: unknown
): BillDifference[] {
  const before = new Map(parseBill(from).map((e) => [e.package, e.version]))
  const after = new Map(parseBill(to).map((e) => [e.package, e.version]))
  const differences: BillDifference[] = []
  for (const [name, version] of after) {
    const previous = before.get(name)
    if (previous === undefined)
      differences.push({ package: name, change: 'added', from: null, to: version })
    else if (previous !== version)
      differences.push({
        package: name,
        change: 'version-changed',
        from: previous,
        to: version,
      })
  }
  for (const [name, version] of before)
    if (!after.has(name))
      differences.push({ package: name, change: 'removed', from: version, to: null })
  return differences.sort((a, b) => a.package.localeCompare(b.package))
}

export type CompareEntry = {
  version: string
  category: string
  summary: string
  breaking: boolean
  userVisible: boolean
}

export type Compare = {
  unit: string
  from: string
  to: string
  entries: CompareEntry[]
  breaking: CompareEntry[]
  migrations: string[]
  billOfMaterials: BillDifference[]
}

type ReleasedRow = Awaited<
  ReturnType<typeof repository.listReleasedEntries>
>[number]

/**
 * Entries in releases after `from` up to and including `to`, with the
 * migrations and bill-of-materials differences between the two endpoints.
 */
export function compareReleases(
  unit: string,
  released: readonly ReleasedRow[],
  from: string,
  to: string
): Compare | null {
  const start = released.find((release) => release.version === from)
  const end = released.find((release) => release.version === to)
  if (!start || !end) return null
  const [low, high] =
    compareReleaseVersions(from, to) <= 0 ? [from, to] : [to, from]
  const between = released
    .filter(
      (release) =>
        compareReleaseVersions(release.version, low) > 0 &&
        compareReleaseVersions(release.version, high) <= 0
    )
    .sort((a, b) => compareReleaseVersions(a.version, b.version))
  const entries = between.flatMap((release) =>
    release.changeEntries.map((entry) => ({
      version: release.version,
      category: entry.category,
      summary: entry.summary,
      breaking: entry.breaking,
      userVisible: entry.userVisible,
    }))
  )
  const migrations = between.flatMap((release) => {
    const listed = (release.artifact as { migrations?: unknown } | null)
      ?.migrations
    return Array.isArray(listed)
      ? listed.filter((item): item is string => typeof item === 'string')
      : []
  })
  return {
    unit,
    from,
    to,
    entries,
    breaking: entries.filter((entry) => entry.breaking),
    migrations: [...new Set(migrations)],
    billOfMaterials: diffBillOfMaterials(
      start.billOfMaterials,
      end.billOfMaterials
    ),
  }
}

const ENVIRONMENTS = new Set(['preview', 'staging', 'production'])

export async function compare(
  organizationId: string,
  projectId: string,
  unitRef: string,
  from: string,
  to: string
): Promise<ServiceResult<Compare>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const unit = await unitsRepository.retrieveUnit(tenant.id, project.id, unitRef)
  if (!unit)
    return {
      data: null,
      error: getError('projects/release-unit-not-found', {
        params: { unit: unitRef },
      }),
    }

  const resolveVersion = async (ref: string): Promise<string> => {
    if (!ENVIRONMENTS.has(ref)) return ref
    const row = await deployments.latestSucceeded(tenant.id, unit.id, ref)
    return row?.release.version ?? ref
  }
  const [fromVersion, toVersion] = await Promise.all([
    resolveVersion(from),
    resolveVersion(to),
  ])
  const released = await repository.listReleasedEntries(tenant.id, unit.id)
  const result = compareReleases(unit.tagPrefix, released, fromVersion, toVersion)
  if (!result)
    return {
      data: null,
      error: getError('projects/release-not-found'),
    }
  return { data: result, error: null }
}
