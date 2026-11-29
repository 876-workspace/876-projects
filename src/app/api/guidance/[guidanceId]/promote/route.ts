import 'server-only'

import type { NextRequest } from 'next/server'

import { authorizeGuidanceMutation, respondGuidanceResult } from '../../_lib'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

type Context = { params: Promise<{ guidanceId: string }> }

/**
 * Promotes a project-scoped mirrored guidance artifact into an organization
 * shared draft via the Phase 14a SDK helper.
 */
export async function POST(_request: NextRequest, context: Context) {
  const auth = await authorizeGuidanceMutation(context.params)
  if (auth.response) return auth.response

  const result = await projects.guidance.promote(auth.orgId, auth.guidanceId)
  return respondGuidanceResult(result, 201)
}
