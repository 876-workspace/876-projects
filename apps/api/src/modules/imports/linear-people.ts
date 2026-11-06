import { getError, type ProjectsError } from '../../http/errors.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { isWorkspaceMember } from '../../platform/workspace-membership.js'
import * as tenants from '../tenants/index.js'
import {
  readPeople,
  type LinearPerson,
  type LinearRefs,
} from './linear-import.types.js'
import { resolveVerifiedUserByEmail } from './linear-resolve.js'
import * as repository from './imports.repository.js'
import type { ImportJobRow } from './imports.serializers.js'

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

/** Automatic matching: verified email of an active member only; no name matching. */
export async function buildPeople(
  organizationId: string,
  users: LinearRefs['users']
): Promise<LinearPerson[]> {
  const people: LinearPerson[] = []
  for (const user of users) {
    const userId = user.email
      ? await resolveVerifiedUserByEmail(organizationId, user.email)
      : null
    people.push({
      linearId: user.id,
      name: user.name,
      email: user.email,
      userId,
      matchedBy: userId ? 'email' : null,
    })
  }
  return people
}

function previewRecord(job: ImportJobRow): Record<string, unknown> {
  return typeof job.preview === 'object' && job.preview !== null
    ? (job.preview as Record<string, unknown>)
    : {}
}

async function loadJob(
  organizationId: string,
  jobId: string
): Promise<
  { job: ImportJobRow; tenantId: string; error: null } | { error: ProjectsError }
> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return { error: getError('projects/tenant-not-found') }
  const job = await repository.retrieveJob(tenant.id, jobId)
  if (!job || job.source !== 'linear-api')
    return { error: getError('projects/import-job-not-found') }
  return { job, tenantId: tenant.id, error: null }
}

export async function listLinearPeople(
  organizationId: string,
  jobId: string
): Promise<ServiceResult<LinearPerson[]>> {
  const loaded = await loadJob(organizationId, jobId)
  if (loaded.error) return { data: null, error: loaded.error }
  return { data: readPeople(loaded.job.preview), error: null }
}

/**
 * Manual match, or null to keep a person as historical attribution only. The
 * target must be an active member; a mapping can change only before commit.
 */
export async function setLinearPersonMapping(
  organizationId: string,
  jobId: string,
  linearId: string,
  userId: string | null
): Promise<ServiceResult<LinearPerson[]>> {
  const loaded = await loadJob(organizationId, jobId)
  if (loaded.error) return { data: null, error: loaded.error }
  const { job, tenantId } = loaded
  if (job.status !== 'preview' || job.fetchStatus !== 'complete')
    return { data: null, error: getError('projects/import-job-not-ready') }
  const people = readPeople(job.preview)
  const index = people.findIndex((person) => person.linearId === linearId)
  if (index < 0)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: `Unknown Linear person '${linearId}'.`,
      }),
    }
  if (userId && !(await isWorkspaceMember(organizationId, userId)))
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'That user is not an active member of this workspace.',
      }),
    }
  people[index] = {
    ...people[index]!,
    userId,
    matchedBy: userId ? 'manual' : null,
  }
  await repository.updateJobPreview(
    tenantId,
    jobId,
    { ...previewRecord(job), people },
    toDbUnixSeconds(nowUnixSeconds())
  )
  return { data: people, error: null }
}
