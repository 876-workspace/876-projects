import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { visibleProjectIds } from '../initiatives/index.js'
import * as projects from '../projects/index.js'
import type { ProjectActor } from '../projects/project-activity.js'
import { canSharePublicly } from '../tenants/public-sharing.service.js'
import * as tenants from '../tenants/index.js'
import * as changeEntries from './change-entries.repository.js'
import * as deployments from './deployments.repository.js'
import { readiness, type Readiness } from './release-readiness.js'
import * as repository from './release-units.repository.js'
import * as releases from './releases.repository.js'
import {
  compareReleaseVersions,
  parseReleaseVersion,
  proposeReleaseVersion,
} from './release-versions.js'
import type {
  CreateReleaseUnitInput,
  UpdateReleaseUnitInput,
} from './releases.schemas.js'
import {
  serializeChangeEntry,
  serializeDeployment,
  serializeReleaseUnit,
  type SerializedChangeEntry,
  type SerializedDeployment,
  type SerializedReleaseUnit,
} from './releases.serializers.js'

type Scope = {
  tenant: { id: string }
  project: { id: string; name: string; slug: string }
}

async function resolveScope(
  organizationId: string,
  projectId: string
): Promise<ServiceResult<Scope>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenant, project }, error: null }
}

function notFound(unit: string) {
  return getError('projects/release-unit-not-found', { params: { unit } })
}

export async function list(
  organizationId: string,
  projectId: string
): Promise<ServiceResult<{ items: SerializedReleaseUnit[] }>> {
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  const rows = await repository.listUnits(
    scope.data.tenant.id,
    scope.data.project.id
  )
  return { data: { items: rows.map(serializeReleaseUnit) }, error: null }
}

export async function retrieve(
  organizationId: string,
  projectId: string,
  unitRef: string
): Promise<ServiceResult<SerializedReleaseUnit>> {
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  const row = await repository.retrieveUnit(
    scope.data.tenant.id,
    scope.data.project.id,
    unitRef
  )
  if (!row) return { data: null, error: notFound(unitRef) }
  return { data: serializeReleaseUnit(row), error: null }
}

export async function create(
  organizationId: string,
  projectId: string,
  input: CreateReleaseUnitInput,
  actor: ProjectActor,
  canConfigurePublicChangelog = true
): Promise<ServiceResult<SerializedReleaseUnit>> {
  if (input.publicChangelog === true && !canConfigurePublicChangelog)
    return { data: null, error: getError('projects/forbidden') }
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  const tenantId = scope.data.tenant.id
  if (
    input.publicChangelog === true &&
    !(await canSharePublicly(tenantId, scope.data.project.id))
  )
    return { data: null, error: getError('projects/public-sharing-blocked') }
  if (
    await repository.unitIdentityTaken(tenantId, {
      tagPrefix: input.tagPrefix,
      packageName: input.packageName,
    })
  )
    return { data: null, error: getError('projects/release-unit-taken') }
  if (
    input.softwareEntityId &&
    !(await repository.softwareEntityInProject(
      tenantId,
      scope.data.project.id,
      input.softwareEntityId
    ))
  )
    return { data: null, error: notFound(input.softwareEntityId) }

  const row = await repository.createUnit(
    tenantId,
    scope.data.project,
    input,
    toDbUnixSeconds(nowUnixSeconds()),
    actor
  )
  return { data: serializeReleaseUnit(row), error: null }
}

/** Moving a unit to another repository or path changes only the unit row; Releases and history stay. */
export async function update(
  organizationId: string,
  projectId: string,
  unitRef: string,
  input: UpdateReleaseUnitInput,
  actor: ProjectActor,
  canConfigurePublicChangelog = true
): Promise<ServiceResult<SerializedReleaseUnit>> {
  if (input.publicChangelog !== undefined && !canConfigurePublicChangelog)
    return { data: null, error: getError('projects/forbidden') }
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  const tenantId = scope.data.tenant.id
  if (
    input.publicChangelog === true &&
    !(await canSharePublicly(tenantId, scope.data.project.id))
  )
    return { data: null, error: getError('projects/public-sharing-blocked') }
  const existing = await repository.retrieveUnit(
    tenantId,
    scope.data.project.id,
    unitRef
  )
  if (!existing) return { data: null, error: notFound(unitRef) }
  if (
    await repository.unitIdentityTaken(
      tenantId,
      { tagPrefix: input.tagPrefix, packageName: input.packageName },
      existing.id
    )
  )
    return { data: null, error: getError('projects/release-unit-taken') }

  const row = await repository.updateUnit(
    tenantId,
    existing,
    input,
    toDbUnixSeconds(nowUnixSeconds()),
    actor
  )
  return { data: serializeReleaseUnit(row), error: null }
}

/** How many released, non-prerelease versions are newer than the installed one. */
export function behindCount(
  installed: string,
  releasedVersions: readonly string[]
): number {
  return releasedVersions.filter(
    (version) =>
      parseReleaseVersion(version)?.pre === null &&
      compareReleaseVersions(version, installed) > 0
  ).length
}

/** True when any released version newer than `installed` carries a breaking change entry. */
export function breakingAvailable(
  installed: string,
  released: ReadonlyArray<{ version: string; breaking: boolean }>
): boolean {
  return released.some(
    (release) =>
      release.breaking && compareReleaseVersions(release.version, installed) > 0
  )
}

export async function breakingAvailableFor(
  organizationId: string,
  projectId: string,
  unitRef: string,
  installed: string
): Promise<ServiceResult<boolean>> {
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  const unit = await repository.retrieveUnit(
    scope.data.tenant.id,
    scope.data.project.id,
    unitRef
  )
  if (!unit) return { data: null, error: notFound(unitRef) }
  const released = await repository.listReleasedWithBreaking(unit.id)
  return { data: breakingAvailable(installed, released), error: null }
}

export type UnitConsumer = {
  unit: SerializedReleaseUnit
  /** Version of this package in the consumer's latest production bill of materials. */
  installedVersion: string | null
  /** Releases of this unit newer than the installed version; null when nothing is installed. */
  behind: number | null
  breakingAvailable: boolean
}

type BillEntry = { package?: unknown; version?: unknown }

/** Units that use or consume this one, in any Project the caller can read. */
export async function consumers(
  organizationId: string,
  projectId: string,
  unitRef: string
): Promise<ServiceResult<UnitConsumer[]>> {
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  const tenantId = scope.data.tenant.id
  const unit = await repository.retrieveUnit(
    tenantId,
    scope.data.project.id,
    unitRef
  )
  if (!unit) return { data: null, error: notFound(unitRef) }

  const candidates = await repository.listConsumerUnits(
    tenantId,
    unit.softwareEntityId
  )
  const readable = new Set(
    await visibleProjectIds(
      tenantId,
      candidates.map((candidate) => candidate.projectId)
    )
  )
  const visible = candidates.filter((candidate) =>
    readable.has(candidate.projectId)
  )
  const released = await repository.listReleasedWithBreaking(unit.id)

  const items = await Promise.all(
    visible.map(async (consumer): Promise<UnitConsumer> => {
      const deployment = await deployments.latestSucceeded(
        tenantId,
        consumer.id,
        'production'
      )
      const bill = deployment?.release.billOfMaterials
      const installedVersion =
        unit.packageName && Array.isArray(bill)
          ? (((bill as BillEntry[]).find(
              (entry) => entry.package === unit.packageName
            )?.version as string | undefined) ?? null)
          : null
      return {
        unit: serializeReleaseUnit(consumer),
        installedVersion,
        behind: installedVersion
          ? behindCount(
              installedVersion,
              released.map((release) => release.version)
            )
          : null,
        breakingAvailable: installedVersion
          ? breakingAvailable(installedVersion, released)
          : false,
      }
    })
  )
  return { data: items, error: null }
}

export type UnitStatus = {
  unit: SerializedReleaseUnit
  pending: SerializedChangeEntry[]
  /** Version `prepare` would create now; null when nothing is pending. */
  proposedVersion: string | null
  consumers: UnitConsumer[]
  /** Readiness of the unit's open (draft or candidate) Release; null when there is none. */
  readiness: Readiness | null
  /** Latest succeeded Deployment per environment (and edition). */
  current: Array<{
    environment: string
    edition: string
    version: string
    releaseId: string
    deployment: SerializedDeployment
  }>
}

const STATUS_ENVIRONMENTS = ['preview', 'staging', 'production'] as const

export async function status(
  organizationId: string,
  projectId: string,
  unitRef: string
): Promise<ServiceResult<UnitStatus>> {
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  const tenantId = scope.data.tenant.id
  const unit = await repository.retrieveUnit(
    tenantId,
    scope.data.project.id,
    unitRef
  )
  if (!unit) return { data: null, error: notFound(unitRef) }

  const [entries, history, consumerResult, latest] = await Promise.all([
    changeEntries.listUnreleased(tenantId, unit.id),
    releases.listReleasesOfUnit(unit.id),
    consumers(organizationId, projectId, unit.id),
    Promise.all(
      STATUS_ENVIRONMENTS.map((environment) =>
        deployments.latestSucceeded(tenantId, unit.id, environment)
      )
    ),
  ])
  if (consumerResult.error) return consumerResult

  const proposedVersion =
    entries.length === 0
      ? null
      : proposeReleaseVersion({
          releasedVersions: history
            .filter((release) => release.status === 'released')
            .map((release) => release.version),
          existingVersions: history.map((release) => release.version),
          entries,
        })
  const openRelease = await releases.retrieveOpenRelease(unit.id)
  const ready = openRelease
    ? await readiness(organizationId, openRelease, unit)
    : null
  if (ready?.error) return ready
  return {
    data: {
      unit: serializeReleaseUnit(unit),
      readiness: ready?.data ?? null,
      pending: entries.map(serializeChangeEntry),
      proposedVersion,
      consumers: consumerResult.data,
      current: latest.flatMap((row) => {
        if (!row) return []
        const { release, ...deployment } = row
        return [
          {
            environment: row.environment,
            edition: row.edition,
            version: release.version,
            releaseId: release.id,
            deployment: serializeDeployment(deployment as never),
          },
        ]
      }),
    },
    error: null,
  }
}
