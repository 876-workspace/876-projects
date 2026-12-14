import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { projectsFailure } from '@/app/api/_lib/projects-failure'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { ApiContext } from '@/types/access'

export const runtime = 'nodejs'

const updateLabelSchema = z.strictObject({
  name: z.string().trim().min(1).max(60).optional(),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  description: z.string().trim().max(500).nullable().optional(),
  parentId: z.string().min(1).nullable().optional(),
  isGroup: z.boolean().optional(),
  position: z.number().int().min(0).max(99999).optional(),
  archived: z.boolean().optional(),
})

type RouteContext = { params: Promise<{ labelId: string }> }

function conflictMessage(details: unknown): string | null {
  if (typeof details !== 'object' || details === null) return null
  const {
    issues = 0,
    projects = 0,
    initiatives = 0,
  } = details as Record<string, number>
  return `${issues} issues, ${projects} projects and ${initiatives} initiatives would carry two labels of this group.`
}

/** Moves a label into or out of a group; `?resolve=keep-latest` clears duplicates. */
export async function PATCH(request: NextRequest, route: RouteContext) {
  const auth: ApiContext = await requireApiAccess({
    module: 'issues',
    permission: 'labels.create',
  })
  if (auth.response) return auth.response

  const { labelId } = await route.params
  const parsed = updateLabelSchema.safeParse(
    await request.json().catch(() => null)
  )
  if (!parsed.success)
    return apiJson({ error: 'Choose a valid label change.' }, { status: 422 })
  const resolve =
    request.nextUrl.searchParams.get('resolve') === 'keep-latest'
      ? 'keep-latest'
      : undefined

  const result = await projects.labels.update(
    auth.orgId,
    labelId,
    parsed.data,
    {
      resolve,
    }
  )
  if (result.error || !result.data)
    return projectsFailure(
      result.error
        ? {
            code: result.error.code,
            message:
              result.error.code === 'projects/label-group-conflict'
                ? (conflictMessage(result.error.details) ??
                  result.error.message)
                : result.error.message,
          }
        : { code: 'projects/label-update-failed', message: 'Label not saved.' }
    )
  return apiJson(
    { data: result.data },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}

export async function DELETE(_request: NextRequest, route: RouteContext) {
  const auth: ApiContext = await requireApiAccess({
    module: 'issues',
    permission: 'labels.delete',
  })
  if (auth.response) return auth.response

  const { labelId } = await route.params
  const result = await projects.labels.delete(auth.orgId, labelId)
  if (result.error) return projectsFailure(result.error)

  return apiJson(
    { data: result.data },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
