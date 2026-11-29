import { getError } from '../../http/errors.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import {
  canWriteProject,
  type KnowledgeActor,
} from '../software/knowledge.actor.js'
import * as pages from './docs.repository.js'
import * as repository from './docs.approval.repository.js'
import { retrieveDetail } from './docs.reads.js'
import { resolveApprovalActor } from './docs.approval-actor.js'

export async function approvePage(
  organizationId: string,
  projectRef: string,
  pageRef: string,
  verifiedUserId: string | null,
  caller?: KnowledgeActor
) {
  const actor = await resolveApprovalActor(organizationId, verifiedUserId)
  if (!actor.data) return actor
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const knowledgeActor: KnowledgeActor = caller ?? {
    kind: 'person',
    userId: actor.data.userId,
    executionId: null,
    delegatedProjectId: null,
  }
  const writeAccess = await canWriteProject(
    {
      id: project.id,
      tenantId: project.tenantId ?? tenant.id,
      visibility: project.visibility ?? 'organization',
    },
    knowledgeActor
  )
  if (!writeAccess.ok) return { data: null, error: writeAccess.error }
  const page = await pages.resolvePageRef(tenant.id, project.id, pageRef)
  if (!page)
    return { data: null, error: getError('projects/docs-page-not-found') }
  const result = await repository.approvePending(
    tenant.id,
    project.id,
    page.page.id,
    { membershipId: actor.data.membershipId, userId: actor.data.userId },
    BigInt(nowUnixSeconds())
  )
  if (result !== 'approved')
    return {
      data: null,
      error: getError(
        result === 'not-pending'
          ? 'projects/docs-approval-not-pending'
          : 'projects/docs-draft-conflict'
      ),
    }
  return retrieveDetail(organizationId, project.id, page.page.id, {
    actor: knowledgeActor,
  })
}
