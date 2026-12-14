import { apiError, apiSuccess } from '@876/projects/shared/core/api'
import { cookies } from 'next/headers'

import { getPlatformClient } from '@/lib/clients/platform'
import { setActiveOrganization } from '@/lib/auth/active-organization-cookie'
import { getAuthSession, isSignedSession } from '@/lib/auth/session'
import { switchOrganizationInputSchema } from '@/types/auth'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  const body = await request.json().catch(() => null)
  const parsed = switchOrganizationInputSchema.safeParse(body)
  if (!parsed.success)
    return apiError('Enter a valid organization identifier.', {
      status: 400,
      code: 'invalid_request',
    })

  const session = await getAuthSession()
  if (!isSignedSession(session))
    return apiError('Authentication is required.', {
      status: 401,
      code: 'auth/unauthorized',
    })

  const platform = await getPlatformClient()
  const membershipsResult = await platform.memberships.listRouting({
    userId: session.user.id,
    status: 'active',
  })
  const membership = membershipsResult.data?.data.find(
    (candidate) =>
      candidate.status === 'active' &&
      candidate.organization.id === parsed.data.organizationId &&
      candidate.organization.status === 'active'
  )
  if (membershipsResult.error || !membership)
    return apiError('Organization access is not permitted.', {
      status: 403,
      code: 'forbidden',
    })

  setActiveOrganization(await cookies(), parsed.data.organizationId)

  return apiSuccess({ ok: true })
}
