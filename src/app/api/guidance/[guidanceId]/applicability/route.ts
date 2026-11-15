import 'server-only'

import { guidancePatchApplicabilityInputSchema } from '@876/projects/guidance'
import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'

import { authorizeGuidanceMutation, respondGuidanceResult } from '../../_lib'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

type Context = { params: Promise<{ guidanceId: string }> }

/**
 * Updates Project, repository, or rule applicability on a guidance artifact
 * using the underlying Phase 14a SDK helpers.
 */
export async function PATCH(request: NextRequest, context: Context) {
  const auth = await authorizeGuidanceMutation(context.params)
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = guidancePatchApplicabilityInputSchema.safeParse(body)
  if (!parsed.success)
    return apiJson({ error: 'Enter valid applicability settings.' }, { status: 422 })

  const { projects: projectIds, repositories, applicability, changeSummary } =
    parsed.data

  if (
    projectIds !== undefined &&
    repositories === undefined &&
    applicability === undefined &&
    changeSummary === undefined
  ) {
    const result = await projects.guidance.assignProjects(
      auth.orgId,
      auth.guidanceId,
      projectIds
    )
    return respondGuidanceResult(result)
  }

  if (
    repositories !== undefined &&
    projectIds === undefined &&
    applicability === undefined &&
    changeSummary === undefined
  ) {
    const result = await projects.guidance.assignRepositories(
      auth.orgId,
      auth.guidanceId,
      repositories
    )
    return respondGuidanceResult(result)
  }

  const result = await projects.guidance.patchApplicability(
    auth.orgId,
    auth.guidanceId,
    parsed.data
  )
  return respondGuidanceResult(result)
}
