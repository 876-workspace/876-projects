import { apiError, apiSuccess } from '@876/projects/shared/core/api'

import { getAuthSession, isSignedSession } from '@/lib/auth/session'
import { clientErrorSchema } from '@/design-system/adaptive/pwa/client-error-report'

export const runtime = 'nodejs'

/** Bodies larger than this are not read. */
const MAX_BODY_BYTES = 2 * 1024

/**
 * Failed pages from the error boundaries, one per error. Logs one structured
 * line that Workers Logs keeps and can filter by `type`. Only signed-in
 * sessions report, so nobody outside Projects can fill the logs.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isSignedSession(await getAuthSession()))
    return apiError('Sign in to report errors.', { status: 401 })

  const length = Number(request.headers.get('content-length') ?? '0')
  if (length > MAX_BODY_BYTES)
    return apiError('The error report is too large.', { status: 413 })

  const text = await request.text().catch(() => '')
  if (text.length > MAX_BODY_BYTES)
    return apiError('The error report is too large.', { status: 413 })

  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return apiError('The error report is not JSON.')
  }

  const parsed = clientErrorSchema.safeParse(body)
  if (!parsed.success) return apiError('The error report is not valid.')

  console.error(JSON.stringify({ type: 'client-error', ...parsed.data }))
  return apiSuccess({ accepted: 1 }, { status: 202 })
}
