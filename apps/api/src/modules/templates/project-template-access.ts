import type { Request, Response } from 'express'

import { sendProjectsError } from '../../http/result.js'
import * as projects from '../projects/index.js'
import {
  canReadProject,
  canReadSharedScope,
  effectiveTeamPrincipal,
  isEffectiveAdmin,
  isPlainService,
  resolveProjectActor,
  sendAccessFailure,
  type KnowledgeActor,
} from '../software/index.js'
import * as teams from '../teams/index.js'
import * as tenants from '../tenants/index.js'

export async function resolveTemplateViewer(req: Request, res: Response) {
  const organizationId = String(req.params.organizationId ?? '')
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) {
    sendProjectsError(res, 'projects/tenant-not-found')
    return null
  }
  try {
    const actor = await resolveProjectActor(req, res, tenant.id)
    return { actor, tenantId: tenant.id, organizationId }
  } catch (error) {
    if (sendAccessFailure(res, error)) return null
    throw error
  }
}

type Mode = 'read' | 'manage' | 'use'

function hasProjectPermission(actor: KnowledgeActor, mode: Mode) {
  if (
    actor.denied ||
    actor.delegatedProjectId ||
    actor.kind === 'agent' ||
    (actor.operatorRead && mode !== 'read')
  )
    return false
  if (isPlainService(actor) || isEffectiveAdmin(actor)) return true
  const permissions = effectiveTeamPrincipal(actor)?.permissions ?? []
  return (
    permissions.includes('projects.edit') ||
    (mode === 'read' && permissions.includes('projects.view'))
  )
}

export async function templateAudience(actor: KnowledgeActor, teamId?: string) {
  const hasPermission = hasProjectPermission(actor, 'read')
  const principal = effectiveTeamPrincipal(actor)
  const teamIds =
    hasPermission && principal
      ? await teams.listReadableTeamIds(principal, { membersOnly: true })
      : []
  return {
    workspace: !teamId && hasPermission && canReadSharedScope(actor),
    teamIds: teamId ? teamIds.filter((id) => id === teamId) : teamIds,
  }
}

export async function canAccessTemplate(
  actor: KnowledgeActor,
  teamId: string | null,
  mode: Mode
) {
  if (!hasProjectPermission(actor, mode)) return false
  if (teamId === null) return canReadSharedScope(actor)
  const principal = effectiveTeamPrincipal(actor)
  if (!principal) return false
  try {
    if (!(await teams.isActiveTemplateTeamMember(principal, teamId)))
      return false
    if (mode === 'read') return true
    if (mode === 'use')
      return await teams.canCreateIssueForTeam(principal, teamId)
    return await teams.assertTeamOwner(principal, teamId)
  } catch (error) {
    if (error instanceof teams.TeamOperationError) return false
    throw error
  }
}

export async function canReadTemplateSource(
  actor: KnowledgeActor,
  tenantId: string,
  projectId: string,
  teamId: string | null
) {
  const source = await projects.resolveProjectRow(tenantId, projectId)
  if (source?.visibility !== 'organization') return false
  return (
    (await canReadProject(source, actor)) &&
    teams.canShareProjectSourceWithTemplateScope(tenantId, source.id, teamId)
  )
}
