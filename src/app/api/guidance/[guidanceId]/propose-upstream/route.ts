import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

import { authorizeGuidanceMutation, respondGuidanceResult } from '../../_lib'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

const proposeUpstreamInputSchema = z
  .object({
    bodyMarkdown: z.string().min(1),
    repositoryId: z.string().min(1).optional(),
    repository: z.string().min(1).optional(),
    changeSummary: z.string().max(1000).optional(),
  })
  .strict()

type ProposeUpstreamInput = z.infer<typeof proposeUpstreamInputSchema>

type GuidanceClientWithProposeUpstream = typeof projects.guidance & {
  proposeUpstream?: (
    orgId: string,
    guidanceId: string,
    input: ProposeUpstreamInput
  ) => Promise<
    | {
        data: {
          revisionNumber?: number
          revision?: { revisionNumber?: number }
        }
        error: null
      }
    | { data: null; error: { code: string; message: string } }
  >
}

type Context = { params: Promise<{ guidanceId: string }> }

/**
 * Adapter for Phase 15's `proposeUpstream` SDK helper so the diff modal can
 * submit local repository edits as an upstream draft revision.
 */
export async function POST(request: NextRequest, context: Context) {
  const auth = await authorizeGuidanceMutation(context.params)
  if (auth.response) return auth.response

  const body = await request.json().catch(() => null)
  const parsed = proposeUpstreamInputSchema.safeParse(body)
  if (!parsed.success)
    return apiJson(
      { error: 'Enter a valid rule edit to propose.' },
      { status: 422 }
    )

  const guidanceClient = projects.guidance as GuidanceClientWithProposeUpstream
  if (typeof guidanceClient.proposeUpstream !== 'function') {
    // TODO(guidance): remove fallback once Phase 15 adds guidance.proposeUpstream to @876/projects.
    return apiJson(
      {
        error:
          'Proposing repository edits upstream requires Phase 15 standards sync.',
        code: 'projects/not-implemented',
      },
      { status: 501, code: 'projects/not-implemented' }
    )
  }

  const result = await guidanceClient.proposeUpstream(
    auth.orgId,
    auth.guidanceId,
    parsed.data
  )
  return respondGuidanceResult(result, 201)
}
