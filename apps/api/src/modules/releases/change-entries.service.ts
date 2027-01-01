import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as preferences from '../preferences/index.js'
import * as projects from '../projects/index.js'
import type { ProjectActor } from '../projects/project-activity.js'
import * as tenants from '../tenants/index.js'
import * as repository from './change-entries.repository.js'
import {
  validateChangeEntrySummary,
  type ReleaseNotesWarning,
} from './release-notes-validator.js'
import * as units from './release-units.repository.js'
import type { CreateChangeEntryInput } from './releases.schemas.js'
import {
  serializeChangeEntry,
  type SerializedChangeEntry,
} from './releases.serializers.js'

async function resolveUnit(
  organizationId: string,
  projectId: string,
  unitRef: string
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const unit = await units.retrieveUnit(tenant.id, project.id, unitRef)
  if (!unit)
    return {
      data: null,
      error: getError('projects/release-unit-not-found', {
        params: { unit: unitRef },
      }),
    }
  return {
    data: { tenantId: tenant.id, projectId: project.id, unit },
    error: null,
  }
}

async function resolveNotesLintMode(
  organizationId: string,
  projectId: string
): Promise<ServiceResult<'off' | 'warn' | 'block'>> {
  const settings = await preferences.resolveForProject(
    organizationId,
    projectId,
    ['releases.notes.lintMode']
  )
  if (settings.error !== null) return settings
  const val = settings.data[0]?.value
  return {
    data: val === 'off' || val === 'block' || val === 'warn' ? val : 'warn',
    error: null,
  }
}

export async function create(
  organizationId: string,
  projectId: string,
  input: CreateChangeEntryInput,
  actor: ProjectActor
): Promise<
  ServiceResult<SerializedChangeEntry & { warnings?: ReleaseNotesWarning[] }>
> {
  const scope = await resolveUnit(organizationId, projectId, input.unit)
  if (scope.error) return scope
  const lint = await resolveNotesLintMode(organizationId, scope.data.projectId)
  if (lint.error !== null) return lint
  const lintMode = lint.data
  const warnings =
    lintMode === 'off' ? [] : validateChangeEntrySummary(input.summary)
  if (lintMode === 'block' && warnings.length > 0) {
    return {
      data: null,
      error: getError('projects/release-notes-invalid', {
        params: { n: warnings.length },
        details: { warnings },
      }),
    }
  }
  const row = await repository.createEntry(
    scope.data.tenantId,
    scope.data.projectId,
    scope.data.unit.id,
    input,
    toDbUnixSeconds(nowUnixSeconds()),
    actor,
    actor.type === 'agent' ? actor.id : null
  )
  const serialized = serializeChangeEntry(row)
  return {
    data: warnings.length > 0 ? { ...serialized, warnings } : serialized,
    error: null,
  }
}

/** Pending changes: the unit's entries not yet attached to a Release. */
export async function pending(
  organizationId: string,
  projectId: string,
  unitRef: string
): Promise<ServiceResult<SerializedChangeEntry[]>> {
  const scope = await resolveUnit(organizationId, projectId, unitRef)
  if (scope.error) return scope
  const rows = await repository.listUnreleased(
    scope.data.tenantId,
    scope.data.unit.id
  )
  return { data: rows.map(serializeChangeEntry), error: null }
}

export async function list(
  organizationId: string,
  projectId: string,
  unitRef: string,
  filter: { unreleased?: boolean }
): Promise<ServiceResult<SerializedChangeEntry[]>> {
  if (filter.unreleased) return pending(organizationId, projectId, unitRef)
  const scope = await resolveUnit(organizationId, projectId, unitRef)
  if (scope.error) return scope
  const rows = await repository.listForUnit(
    scope.data.tenantId,
    scope.data.unit.id
  )
  return { data: rows.map(serializeChangeEntry), error: null }
}
