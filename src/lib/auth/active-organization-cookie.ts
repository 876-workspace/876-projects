import 'server-only'
import type { cookies } from 'next/headers'

type OrganizationCookieStore = Awaited<ReturnType<typeof cookies>>

export function setActiveOrganization(
  store: OrganizationCookieStore,
  organizationId: string
) {
  store.set('crm_active_org', organizationId, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * 365,
  })
}
