import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { resolveTeamActorMembershipId } from '@/lib/teams/actor'

export const runtime = 'nodejs'
type Params = { params: Promise<{ teamspaceId: string; resource: string[] }> }
function status(code?: string): 400 | 403 | 404 | 409 | 502 | 503 {
  if (code === 'projects/forbidden') return 403
  if (
    code === 'projects/docs-teamspace-not-found' ||
    code === 'projects/docs-page-not-found' ||
    code === 'projects/team-not-found'
  )
    return 404
  if (code === 'projects/identity-unavailable') return 503
  if (code?.includes('exists')) return 409
  if (code?.startsWith('projects/')) return 400
  return 502
}
async function execute(
  request: NextRequest,
  { params }: Params,
  method: 'GET' | 'POST' | 'DELETE'
) {
  const auth = await requireApiPermission('docs.maintain')
  if (auth.response) return auth.response
  const { teamspaceId, resource } = await params
  const membershipId = await resolveTeamActorMembershipId(
    auth.orgId,
    auth.userId
  )
  if (!membershipId)
    return apiJson(
      { error: 'Your organization Membership could not be verified.' },
      { status: 503 }
    )
  const options = { actorMembershipId: membershipId }
  const [kind, bindingId] = resource
  let result
  if (kind === 'pages') {
    if (method === 'GET')
      result = await projects.docsTeamspaces.pages.list(
        auth.orgId,
        teamspaceId,
        options
      )
    else if (method === 'POST' && !bindingId) {
      const body = await request.json().catch(() => null)
      if (typeof body?.pageId !== 'string')
        return apiJson(
          { error: 'A Docs page ID is required.' },
          { status: 422 }
        )
      result = await projects.docsTeamspaces.pages.link(
        auth.orgId,
        teamspaceId,
        body.pageId,
        options
      )
    } else if (method === 'DELETE' && bindingId)
      result = await projects.docsTeamspaces.pages.unlink(
        auth.orgId,
        teamspaceId,
        bindingId,
        options
      )
  } else if (kind === 'members') {
    if (method === 'GET')
      result = await projects.docsTeamspaces.members.list(
        auth.orgId,
        teamspaceId,
        options
      )
    else if (method === 'POST') {
      const body = await request.json().catch(() => null)
      if (typeof body?.membershipId !== 'string')
        return apiJson(
          { error: 'A Membership ID is required.' },
          { status: 422 }
        )
      result = await projects.docsTeamspaces.members.add(
        auth.orgId,
        teamspaceId,
        body.membershipId,
        options
      )
    } else if (method === 'DELETE' && bindingId)
      result = await projects.docsTeamspaces.members.remove(
        auth.orgId,
        teamspaceId,
        bindingId,
        options
      )
  } else if (kind === 'team-bindings') {
    if (method === 'GET')
      result = await projects.docsTeamspaces.teamBindings.list(
        auth.orgId,
        teamspaceId,
        options
      )
    else if (method === 'POST' && !bindingId) {
      const body = await request.json().catch(() => null)
      if (typeof body?.teamId !== 'string')
        return apiJson({ error: 'A Team ID is required.' }, { status: 422 })
      result = await projects.docsTeamspaces.teamBindings.create(
        auth.orgId,
        teamspaceId,
        body.teamId,
        options
      )
    } else if (method === 'POST' && bindingId)
      result = await projects.docsTeamspaces.teamBindings.sync(
        auth.orgId,
        teamspaceId,
        bindingId,
        options
      )
    else if (method === 'DELETE' && bindingId)
      result = await projects.docsTeamspaces.teamBindings.remove(
        auth.orgId,
        teamspaceId,
        bindingId,
        options
      )
  } else if (kind === 'group-bindings') {
    if (method === 'GET')
      result = await projects.docsTeamspaces.groupBindings.list(
        auth.orgId,
        teamspaceId,
        options
      )
    else if (method === 'POST' && !bindingId) {
      const body = await request.json().catch(() => null)
      if (typeof body?.groupId !== 'string')
        return apiJson(
          { error: 'A Core Group ID is required.' },
          { status: 422 }
        )
      result = await projects.docsTeamspaces.groupBindings.create(
        auth.orgId,
        teamspaceId,
        body.groupId,
        options
      )
    } else if (method === 'POST' && bindingId)
      result = await projects.docsTeamspaces.groupBindings.sync(
        auth.orgId,
        teamspaceId,
        bindingId,
        options
      )
    else if (method === 'DELETE' && bindingId)
      result = await projects.docsTeamspaces.groupBindings.remove(
        auth.orgId,
        teamspaceId,
        bindingId,
        options
      )
  }
  if (!result)
    return apiJson(
      { error: 'Unsupported Teamspace operation.' },
      { status: 404 }
    )
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'Teamspace operation failed.' },
      { status: status(result.error?.code) }
    )
  return apiJson(
    { data: result.data },
    { status: method === 'POST' && !bindingId ? 201 : 200 }
  )
}
export async function GET(request: NextRequest, context: Params) {
  return execute(request, context, 'GET')
}
export async function POST(request: NextRequest, context: Params) {
  return execute(request, context, 'POST')
}
export async function DELETE(request: NextRequest, context: Params) {
  return execute(request, context, 'DELETE')
}
