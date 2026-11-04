import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as issues from '../issues/index.js'
import * as plans from '../plans/index.js'
import * as portal from '../portal/index.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as workStructure from '../work-structure/index.js'
import type {
  CreateResourcePinBody,
  UpdateResourcePinBody,
} from './coordination.schemas.js'
import * as repository from './coordination.repository.js'
import type { ServiceResult } from './coordination.service.js'
import {
  serializeAttachmentPin,
  serializeResourcePin,
  type SerializedResourcePin,
} from './coordination.serializers.js'
import {
  executionBelongsToSubject,
  resolveSubject,
  resolveSubjectActor,
  type CoordinationSubject,
  type CoordinationSubjectType,
} from './coordination.subject.js'
import { tenantFor } from './coordination.tenant.js'
import type { Tombstone } from './status-updates.service.js'

function invalid(param: string, description: string): ProjectsError {
  return getError('projects/invalid-request', { param, description })
}

/** External pins are plain http(s) links; no credentials, no other schemes. */
export function validateExternalUrl(
  raw: string
): { url: string; error: null } | { url: null; error: ProjectsError } {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return { url: null, error: invalid('url', 'The URL is not valid.') }
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:')
    return {
      url: null,
      error: invalid('url', 'Only http and https URLs can be pinned.'),
    }
  if (parsed.username || parsed.password)
    return {
      url: null,
      error: invalid('url', 'URLs with embedded credentials are not allowed.'),
    }
  return { url: parsed.toString(), error: null }
}

async function resolveInternalTarget(
  tenantId: string,
  subject: CoordinationSubject,
  target: {
    targetType: 'issue' | 'goal' | 'project' | 'plan' | 'software-entity'
    targetId: string
  }
): Promise<
  | { id: string; title: string; error: null }
  | { id: null; title: null; error: ProjectsError }
> {
  switch (target.targetType) {
    case 'issue': {
      const issue = await issues.resolveIssue(tenantId, target.targetId)
      if (!issue || issue.deletedAt !== null)
        return {
          id: null,
          title: null,
          error: getError('projects/issue-not-found'),
        }
      // The identifier, not the title: the caller may not be able to read it.
      return { id: issue.id, title: issue.identifier, error: null }
    }
    case 'goal': {
      const goal = await workStructure.resolveGoalById(
        tenantId,
        target.targetId
      )
      if (
        !goal ||
        !(await executionBelongsToSubject(tenantId, subject, goal.projectId))
      )
        return {
          id: null,
          title: null,
          error: getError('projects/goal-not-found'),
        }
      return { id: goal.id, title: goal.name, error: null }
    }
    case 'plan': {
      const plan = await plans.resolvePlanById(tenantId, target.targetId)
      if (
        !plan ||
        !(await executionBelongsToSubject(tenantId, subject, plan.projectId))
      )
        return {
          id: null,
          title: null,
          error: getError('projects/plan-not-found'),
        }
      return { id: plan.id, title: plan.title, error: null }
    }
    case 'software-entity': {
      // Software entities are Project-scoped; an Initiative has no entities.
      const entity =
        subject.type === 'project'
          ? await software.findEntityById(tenantId, subject.id, target.targetId)
          : null
      if (!entity || entity.archivedAt !== null)
        return {
          id: null,
          title: null,
          error: getError('projects/software-entity-not-found'),
        }
      return { id: entity.id, title: entity.name, error: null }
    }
    case 'project': {
      const project = await projects.resolveProject(tenantId, target.targetId)
      if (!project || project.id === subject.id)
        return {
          id: null,
          title: null,
          error: project
            ? invalid('targetId', 'A project cannot be pinned to itself.')
            : getError('projects/project-not-found'),
        }
      return { id: project.id, title: project.name, error: null }
    }
  }
}

export async function listResources(
  organizationId: string,
  projectRef: string,
  type: CoordinationSubjectType = 'project'
): Promise<ServiceResult<SerializedResourcePin[]>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const resolved = await resolveSubject(tenant.tenantId, type, projectRef)
  if (resolved.error) return { data: null, error: resolved.error }
  const { subject } = resolved
  const pins = await repository.listResourcePins(
    tenant.tenantId,
    subject.type,
    subject.id
  )
  const links = subject.projectId
    ? await portal.listProjectLevelAttachmentLinks(
        tenant.tenantId,
        subject.projectId
      )
    : []
  const base = pins.length
  return {
    data: [
      ...pins.map(serializeResourcePin),
      ...links.map((link, index) => serializeAttachmentPin(link, base + index)),
    ],
    error: null,
  }
}

export async function createResource(
  organizationId: string,
  projectRef: string,
  body: CreateResourcePinBody,
  authorUserId: string | null,
  type: CoordinationSubjectType = 'project'
): Promise<ServiceResult<SerializedResourcePin>> {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const resolved = await resolveSubject(tenant.tenantId, type, projectRef)
  if (resolved.error) return { data: null, error: resolved.error }
  const { subject } = resolved

  let fields: {
    kind: string
    url: string | null
    targetType: string | null
    targetId: string | null
    title: string
  }
  if (body.kind === 'external-link') {
    const checked = validateExternalUrl(body.url)
    if (checked.error) return { data: null, error: checked.error }
    fields = {
      kind: 'external-link',
      url: checked.url,
      targetType: null,
      targetId: null,
      title: body.title ?? new URL(checked.url).host,
    }
  } else {
    const target = await resolveInternalTarget(tenant.tenantId, subject, body)
    if (target.error) return { data: null, error: target.error }
    fields = {
      kind: 'internal',
      url: null,
      targetType: body.targetType,
      targetId: target.id,
      title: body.title ?? target.title,
    }
  }

  const userId = body.authorUserId ?? authorUserId
  const actor = await resolveSubjectActor(
    organizationId,
    tenant.tenantId,
    subject,
    {
      ...(userId ? { authorUserId: userId } : {}),
      ...(body.authorExecutionId
        ? { authorExecutionId: body.authorExecutionId }
        : {}),
    }
  )
  if (actor.error) return { data: null, error: actor.error }
  const row = await repository.createResourcePin({
    id: generateId('resourcePin'),
    tenantId: tenant.tenantId,
    subjectType: subject.type,
    subjectId: subject.id,
    ...fields,
    position: body.position ?? 0,
    actor: actor.data,
    createdByUserId: userId,
    createdAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  return { data: serializeResourcePin(row), error: null }
}

async function findPin(
  organizationId: string,
  projectRef: string,
  pinId: string,
  type: CoordinationSubjectType
) {
  const tenant = await tenantFor(organizationId)
  if (tenant.error) return { error: tenant.error }
  const resolved = await resolveSubject(tenant.tenantId, type, projectRef)
  if (resolved.error) return { error: resolved.error }
  const pin = await repository.retrieveResourcePin(
    tenant.tenantId,
    resolved.subject.type,
    resolved.subject.id,
    pinId
  )
  // Attachment entries are read-only views of AttachmentLink, never pins.
  if (!pin) return { error: getError('projects/resource-pin-not-found') }
  return { pin }
}

export async function updateResource(
  organizationId: string,
  projectRef: string,
  pinId: string,
  body: UpdateResourcePinBody,
  type: CoordinationSubjectType = 'project'
): Promise<ServiceResult<SerializedResourcePin>> {
  const found = await findPin(organizationId, projectRef, pinId, type)
  if (found.error) return { data: null, error: found.error }
  const row = await repository.updateResourcePin(found.pin.id, {
    ...body,
    updatedAt: toDbUnixSeconds(nowUnixSeconds()),
  })
  return { data: serializeResourcePin(row), error: null }
}

export async function removeResource(
  organizationId: string,
  projectRef: string,
  pinId: string,
  type: CoordinationSubjectType = 'project'
): Promise<ServiceResult<Tombstone>> {
  const found = await findPin(organizationId, projectRef, pinId, type)
  if (found.error) return { data: null, error: found.error }
  await repository.deleteResourcePin(found.pin.id)
  return {
    data: { object: 'projects.resource-pin', id: pinId, deleted: true },
    error: null,
  }
}
