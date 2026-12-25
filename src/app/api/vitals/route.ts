import { apiError, apiSuccess } from '@876/projects/shared/core/api'

import {
  MAX_TIMINGS_PER_BATCH,
  MAX_VITALS_PER_BATCH,
  vitalsBatchSchema,
} from '@/design-system/adaptive/pwa/vitals'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'

export const runtime = 'nodejs'

/** Bodies larger than this are not read. */
const MAX_BODY_BYTES = 8 * 1024

/**
 * Field Core Web Vitals and page timings from `WebVitalsReporter`, one batch
 * per page view. Logs one structured line per accepted batch; storage and dashboards come
 * later. The payload holds no user, organization, path values or user agent.
 * Only signed-in sessions report, so nobody outside Projects can fill the logs;
 * a signed-out page's beacon gets 401 and is dropped.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isSignedSession(await getAuthSession()))
    return apiError('Sign in to report vitals.', { status: 401 })

  const length = Number(request.headers.get('content-length') ?? '0')
  if (length > MAX_BODY_BYTES)
    return apiError('The vitals batch is too large.', { status: 413 })

  const text = await request.text().catch(() => '')
  if (text.length > MAX_BODY_BYTES)
    return apiError('The vitals batch is too large.', { status: 413 })

  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return apiError('The vitals batch is not JSON.')
  }

  const parsed = vitalsBatchSchema.safeParse(body)
  if (!parsed.success) return apiError('The vitals batch is not valid.')

  const { metrics, timings } = parsed.data

  // Rate limit: a batch over either cap is dropped, not partly kept.
  if (
    metrics.length > MAX_VITALS_PER_BATCH ||
    timings.length > MAX_TIMINGS_PER_BATCH
  )
    return apiSuccess({ accepted: 0 }, { status: 202 })

  console.info(JSON.stringify({ type: 'web-vitals', ...parsed.data }))
  return apiSuccess(
    { accepted: metrics.length + timings.length },
    { status: 202 }
  )
}
