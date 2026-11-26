import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { getProjectsApiContext } from '@/lib/auth/api-context'
import { requireMembersInviteAccess } from '@/lib/auth/app-access'
import { projects } from '@/lib/clients/projects'
import { getWorkspace } from '@/lib/clients/workspace'

import { resolveInviteUrl } from './_helpers.js'

const inviteCreateSchema = z.object({
  email: z.email(),
  role: z.enum(['admin', 'member', 'guest']).default('member'),
  projectIds: z.array(z.string().min(1)).max(50).optional(),
  projectRole: z.enum(['lead', 'editor', 'viewer']).optional(),
})

function unauthorized() {
  return Response.json(
    {
      data: null,
      error: { code: 'projects/unauthorized', message: 'Unauthorized.' },
    },
    { status: 401 }
  )
}

function invalidBody(message = 'Enter a valid email address and role.') {
  return Response.json(
    {
      data: null,
      error: { code: 'projects/invalid-request', message },
    },
    { status: 400 }
  )
}

function statusForError(code: string | undefined): number {
  if (!code) return 502
  if (code.includes('forbidden')) return 403
  if (code.includes('not-found')) return 404
  if (code.includes('conflict') || code.includes('already')) return 409
  if (
    code.includes('invalid') ||
    code.includes('validation') ||
    code.startsWith('role/')
  )
    return 400
  if (code.includes('unavailable')) return 503
  return 502
}

export async function GET() {
  const context = await getProjectsApiContext()
  if (!context) return unauthorized()
  const guard = await requireMembersInviteAccess(context.orgId)
  if (guard.response) return guard.response

  const workspace = await getWorkspace()
  const result = await workspace.invites.list(context.orgId)
  if (result.error) {
    return Response.json(result, { status: statusForError(result.error.code) })
  }
  return Response.json(result, { status: 200 })
}

export async function POST(request: NextRequest) {
  const context = await getProjectsApiContext()
  if (!context) return unauthorized()
  const guard = await requireMembersInviteAccess(context.orgId)
  if (guard.response) return guard.response

  const rawBody = await request.json().catch(() => null)
  const parsed = inviteCreateSchema.safeParse(rawBody)
  if (!parsed.success) return invalidBody()

  const workspace = await getWorkspace()
  const email = parsed.data.email.trim().toLowerCase()
  const result = await workspace.invites.create(context.orgId, {
    email,
    role: parsed.data.role,
    source_app_slug: '876-projects',
  })
  if (result.error || !result.data) {
    return Response.json(result, {
      status: statusForError(result.error?.code),
    })
  }

  const projectIds = [...new Set(parsed.data.projectIds ?? [])]
  const assignedProjectIds: string[] = []
  const pendingProjectIds: string[] = []

  if (projectIds.length > 0) {
    const membersResult = await workspace.members.list(context.orgId)
    const existingMember = membersResult.data?.data.find(
      (member) =>
        member.status === 'active' && member.email?.toLowerCase() === email
    )
    if (existingMember) {
      const role = parsed.data.projectRole ?? 'editor'
      for (const projectId of projectIds) {
        const added = await projects.teams.addProjectCollaborator(
          context.orgId,
          projectId,
          { membershipId: existingMember.id, role },
          { actorMembershipId: guard.viewer.membershipId }
        )
        if (!added.error) assignedProjectIds.push(projectId)
        else pendingProjectIds.push(projectId)
      }
    } else {
      pendingProjectIds.push(...projectIds)
    }
  }

  const inviteUrl = resolveInviteUrl(result.data, request.nextUrl.origin)
  return Response.json(
    {
      data: {
        ...result.data,
        url: inviteUrl,
        assignedProjectIds,
        pendingProjectIds,
      },
      error: null,
    },
    { status: 201 }
  )
}
