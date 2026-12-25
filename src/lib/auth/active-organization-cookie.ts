import 'server-only'
import type { cookies } from 'next/headers'

type OrganizationCookieStore = Awaited<ReturnType<typeof cookies>>

export const ACTIVE_ORGANIZATION_COOKIE = 'crm_active_org'

export function setActiveOrganization(
  store: OrganizationCookieStore,
  organizationId: string
) {
  store.set(ACTIVE_ORGANIZATION_COOKIE, organizationId, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * 365,
  })
}
