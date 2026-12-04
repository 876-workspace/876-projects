import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { dashboardActor } from '@/features/insights/load'
import { copyName, toDashboard } from '@/features/insights/model'
import { requireApiPermission } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

const bodySchema = z.union([
  z.strictObject({ name: z.string().trim().min(1).max(120) }),
  z.strictObject({ copyOf: z.string().min(1) }),
])

/** Creates an empty dashboard, or a copy of one of the viewer's own. */
export async function POST(request: Request) {
  const auth = await requireApiPermission('dashboard.view')
  if (auth.response !== null) return auth.response
  const body = bodySchema.safeParse(await request.json().catch(() => null))
  if (!body.success)
    return apiJson({ error: 'Enter a name.' }, { status: 422 })
  const actor = dashboardActor(auth.userId)

  let name: string
  let tiles: ReturnType<typeof toDashboard>['tiles'] = []
  if ('copyOf' in body.data) {
    const source = await projects.savedViews.retrieve(
      auth.orgId,
      body.data.copyOf,
      actor
    )
    if (source.error) return projectsFailure(source.error)
    if (source.data.subjectType !== 'dashboard')
      return apiJson(
        { error: 'That dashboard was not found.' },
        { status: 404 }
      )
    name = copyName(source.data.name)
    tiles = toDashboard(source.data).tiles
  } else name = body.data.name

  const result = await projects.savedViews.create(
    auth.orgId,
    {
      subjectType: 'dashboard',
      scopeType: 'tenant',
      name,
      visibility: 'personal',
      filters: {},
      display: { tiles, home: false },
    },
    actor
  )
  if (result.error) return projectsFailure(result.error)
  return apiJson({ data: result.data }, { status: 201 })
}
