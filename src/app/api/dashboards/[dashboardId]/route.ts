import 'server-only'

import { savedDashboardDisplaySchema } from '@876/projects/contracts'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { dashboardActor } from '@/features/insights/load'
import { toDashboard } from '@/features/insights/model'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

type Context = { params: Promise<{ dashboardId: string }> }

const bodySchema = z.strictObject({
  name: z.string().trim().min(1).max(120).optional(),
  tiles: savedDashboardDisplaySchema.shape.tiles.optional(),
  home: z.boolean().optional(),
})

/** These routes change dashboards only, never other saved views. */
async function dashboard(orgId: string, userId: string, viewId: string) {
  const found = await projects.savedViews.retrieve(
    orgId,
    viewId,
    dashboardActor(userId)
  )
  if (found.error) return { response: projectsFailure(found.error) }
  if (found.data.subjectType !== 'dashboard')
    return {
      response: apiJson(
        { error: 'That dashboard was not found.' },
        { status: 404 }
      ),
    }
  return { response: null, current: toDashboard(found.data) }
}

/** Renames a dashboard, replaces its tiles or chooses it as Home. */
export async function PATCH(request: Request, { params }: Context) {
  const auth = await requireApiPermission('dashboard.view')
  if (auth.response !== null) return auth.response
  const body = bodySchema.safeParse(await request.json().catch(() => null))
  if (!body.success)
    return apiJson(
      { error: body.error.issues[0]?.message ?? 'Enter a valid change.' },
      { status: 422 }
    )
  const { name, tiles, home } = body.data
  const { dashboardId } = await params
  const existing = await dashboard(auth.orgId, auth.userId, dashboardId)
  if (existing.response !== null) return existing.response

  const result = await projects.savedViews.update(
    auth.orgId,
    dashboardId,
    {
      ...(name !== undefined ? { name } : {}),
      ...(tiles !== undefined || home !== undefined
        ? {
            display: {
              tiles: tiles ?? existing.current.tiles,
              home: home ?? existing.current.home,
            },
          }
        : {}),
    },
    dashboardActor(auth.userId)
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}

export async function DELETE(_request: Request, { params }: Context) {
  const auth = await requireApiPermission('dashboard.view')
  if (auth.response !== null) return auth.response
  const { dashboardId } = await params
  const existing = await dashboard(auth.orgId, auth.userId, dashboardId)
  if (existing.response !== null) return existing.response
  const result = await projects.savedViews.delete(
    auth.orgId,
    dashboardId,
    dashboardActor(auth.userId)
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data })
}
