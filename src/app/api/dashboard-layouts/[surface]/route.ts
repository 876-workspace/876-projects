import 'server-only'

import {
  LAYOUT_SURFACES,
  saveDashboardLayoutSchema,
  type LayoutSurface,
} from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'

import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { resolveAccessContext } from '@/lib/auth/access-context'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

type Context = { params: Promise<{ surface: string }> }

/**
 * Names the person and what they hold. The service decides which tiles they
 * may save and whether they may set the organization's default.
 */
async function caller(params: Context['params']) {
  const { surface } = await params
  if (!(LAYOUT_SURFACES as readonly string[]).includes(surface))
    return {
      response: apiJson({ error: 'That page was not found.' }, { status: 404 }),
    }
  const auth = await requireApiPermission(
    surface === 'home' ? 'dashboard.view' : 'projects.view'
  )
  if (auth.response !== null) return { response: auth.response }
  const access = await resolveAccessContext(auth.userId, auth.orgId)
  if (access.status !== 'ok')
    return {
      response: apiJson(
        { error: 'Access could not be verified. Try again shortly.' },
        { status: 503 }
      ),
    }
  return {
    response: null,
    orgId: auth.orgId,
    surface: surface as LayoutSurface,
    actor: {
      actorUserId: auth.userId,
      actorPermissions: access.context.permissions,
    },
  }
}

export async function PUT(request: Request, { params }: Context) {
  const who = await caller(params)
  if (who.response !== null) return who.response
  const body = saveDashboardLayoutSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!body.success)
    return apiJson(
      { error: body.error.issues[0]?.message ?? 'Enter a valid layout.' },
      { status: 422 }
    )
  const result = await projects.dashboardLayouts.save(
    who.orgId,
    who.surface,
    body.data,
    who.actor
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function DELETE(_request: Request, { params }: Context) {
  const who = await caller(params)
  if (who.response !== null) return who.response
  const result = await projects.dashboardLayouts.reset(
    who.orgId,
    who.surface,
    who.actor
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
