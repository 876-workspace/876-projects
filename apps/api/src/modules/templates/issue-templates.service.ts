import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import * as issues from '../issues/index.js'
import * as workStructure from '../work-structure/index.js'
import * as repository from './templates.repository.js'
import {
  createIssueTemplateBodySchema,
  issueTemplateDefinitionSchema,
  updateIssueTemplateBodySchema,
  type CreateIssueTemplateBody,
  type IssueTemplateDefinition,
  type UpdateIssueTemplateBody,
} from './templates.schemas.js'
import type { ServiceResult } from './templates.service.js'
import type { ProjectTemplateVersionRow } from './templates.serializers.js'

export async function createIssueFromTemplate(
  organizationId: string,
  templateId: string,
  overrides: issues.CreateIssueBody,
  context?: issues.IssueMutationContext,
  version?: number
): Promise<ServiceResult<issues.SerializedIssue>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return { data: null, error: getError('projects/tenant-not-found') }
  const template = await repository.retrieveIssueTemplate(tenant.id, templateId)
  if (!template || (template.teamId && template.teamId !== overrides.teamId))
    return { data: null, error: getError('projects/template-not-found') }
  const pinnedVersion = version ?? template.currentVersion
  const snapshot = (await repository.listTemplateVersions(tenant.id, templateId))
    .find((item) => item.version === pinnedVersion)
  if (!snapshot) return { data: null, error: getError('projects/template-not-found') }
  const parsed = issueTemplateDefinitionSchema.safeParse(snapshot.definition)
  if (!parsed.success) return { data: null, error: getError('projects/invalid-request') }
  const { titlePrefix, stateKey, ...defaults } = parsed.data.defaults
  const provenance = { templateId, templateVersion: pinnedVersion }
  class ChildCreationError extends Error {
    constructor(readonly projectsError: ProjectsError) { super() }
  }
  const notifications: Array<() => Promise<void>> = []
  try {
    return await issues.create(organizationId, {
      ...defaults,
      ...(stateKey === undefined ? {} : { status: stateKey }),
      ...overrides,
      title: titlePrefix ? `${titlePrefix} ${overrides.title}` : overrides.title,
    }, {
      ...context,
      deferredNotifications: notifications,
      templateProvenance: provenance,
      inCreateTransaction: async (tx, parent) => {
        await context?.inCreateTransaction?.(tx, parent)
        for (const child of parsed.data.subIssues ?? []) {
          const { stateKey: childState, ...childDefaults } = child.defaults ?? {}
          const result = await issues.create(organizationId, {
            ...childDefaults,
            ...(childState === undefined ? {} : { status: childState }),
            projectId: childDefaults.projectId === undefined ? (overrides.projectId === undefined ? defaults.projectId : overrides.projectId) : childDefaults.projectId,
            teamId: overrides.teamId,
            creatorUserId: overrides.creatorUserId,
            title: child.title,
            parentIssueId: parent.id,
          }, { ...context, inCreateTransaction: undefined, transaction: tx, templateProvenance: provenance, deferredNotifications: notifications })
          if (result.error) throw new ChildCreationError(result.error)
        }
      },
    })
  } catch (error) {
    if (error instanceof ChildCreationError) return { data: null, error: error.projectsError }
    throw error
  }
}

async function validateStates(
  tenantId: string,
  teamId: string | null,
  definition: IssueTemplateDefinition
): Promise<ProjectsError | null> {
  const states = await workStructure.listEffectiveWorkflowStates(
    tenantId,
    teamId
  )
  const keys = new Set(states.map((state) => state.key))
  const defaults = [
    definition.defaults,
    ...(definition.subIssues ?? []).map((item) => item.defaults),
  ]
  return defaults.some((item) => item?.stateKey && !keys.has(item.stateKey))
    ? getError('projects/workflow-state-invalid-for-team', { param: 'status' })
    : null
}

export async function listIssueTemplates(
  organizationId: string,
  teamId?: string
): Promise<ServiceResult<repository.IssueTemplateRow[]>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  if (teamId && !(await repository.teamExists(tenant.id, teamId)))
    return { data: null, error: getError('projects/team-not-found') }
  return {
    data: await repository.listIssueTemplates(tenant.id, teamId),
    error: null,
  }
}

export async function retrieveIssueTemplate(
  organizationId: string,
  id: string
): Promise<ServiceResult<repository.IssueTemplateRow>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const row = await repository.retrieveIssueTemplate(tenant.id, id)
  return row
    ? { data: row, error: null }
    : { data: null, error: getError('projects/template-not-found') }
}

export async function listIssueTemplateVersions(
  organizationId: string,
  id: string
): Promise<ServiceResult<ProjectTemplateVersionRow[]>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  if (!(await repository.retrieveIssueTemplate(tenant.id, id)))
    return { data: null, error: getError('projects/template-not-found') }
  return {
    data: await repository.listTemplateVersions(tenant.id, id),
    error: null,
  }
}

export async function removeIssueTemplate(
  organizationId: string,
  id: string
): Promise<ServiceResult<{ id: string; deleted: true }>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const deleted = await repository.deleteIssueTemplate(
    tenant.id,
    id,
    toDbUnixSeconds(nowUnixSeconds())
  )
  return deleted
    ? { data: { id, deleted: true }, error: null }
    : { data: null, error: getError('projects/template-not-found') }
}

export async function createIssueTemplate(
  organizationId: string,
  body: CreateIssueTemplateBody
): Promise<ServiceResult<repository.IssueTemplateRow>> {
  const parsed = createIssueTemplateBodySchema.safeParse(body)
  if (!parsed.success)
    return { data: null, error: getError('projects/invalid-request') }
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const teamId = parsed.data.teamId ?? null
  if (teamId && !(await repository.teamExists(tenant.id, teamId)))
    return { data: null, error: getError('projects/team-not-found') }
  const error = await validateStates(tenant.id, teamId, parsed.data.definition)
  if (error) return { data: null, error }
  const now = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.createIssueTemplate({
    id: generateId('projectTemplate'),
    tenantId: tenant.id,
    teamId,
    name: parsed.data.name,
    description: parsed.data.description ?? null,
    definition: parsed.data.definition,
    versionId: generateId('projectTemplateVersion'),
    now,
  })
  return { data: row, error: null }
}

export async function updateIssueTemplate(
  organizationId: string,
  id: string,
  body: UpdateIssueTemplateBody
): Promise<ServiceResult<repository.IssueTemplateRow>> {
  const parsed = updateIssueTemplateBodySchema.safeParse(body)
  if (!parsed.success)
    return { data: null, error: getError('projects/invalid-request') }
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const existing = await repository.retrieveIssueTemplate(tenant.id, id)
  if (!existing)
    return { data: null, error: getError('projects/template-not-found') }
  if (parsed.data.definition) {
    const error = await validateStates(
      tenant.id,
      existing.teamId,
      parsed.data.definition
    )
    if (error) return { data: null, error }
  }
  try {
    const row = await repository.updateIssueTemplate(tenant.id, id, {
      ...parsed.data,
      versionId: generateId('projectTemplateVersion'),
      now: toDbUnixSeconds(nowUnixSeconds()),
    })
    return { data: row, error: null }
  } catch (error) {
    if (error instanceof repository.TemplateMissingError)
      return { data: null, error: getError('projects/template-not-found') }
    throw error
  }
}
