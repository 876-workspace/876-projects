import type { Metadata } from 'next'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import ContactPortalPage from '@/features/customers/pages/contact-portal-page'
import { endPortalSession } from '@/features/customers/data/portal-actions'
import {
  CONTACT_COOKIE,
  contactPortalHref,
  resolvePortalHost,
} from '@/features/customers/data/portal-host'

export const metadata: Metadata = {
  title: 'Client Portal',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default async function PortalPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string; path?: string[] }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const [{ organizationId, path = [] }, query, host] = await Promise.all([
    params,
    searchParams,
    resolvePortalHost(),
  ])
  const baseHref = contactPortalHref(organizationId)
  async function signOut() {
    'use server'
    const { client, sessionToken } = await resolvePortalHost()
    if (sessionToken)
      await endPortalSession(client, organizationId, sessionToken)
    const cookieStore = await cookies()
    cookieStore.set(CONTACT_COOKIE, '', { path: baseHref, maxAge: 0 })
    redirect(baseHref)
  }
  return (
    <>
      {host.sessionToken && (
        <form
          action={signOut}
          className="mx-auto flex max-w-4xl justify-end px-6 pt-4"
        >
          <button className="text-muted-foreground hover:text-foreground text-sm">
            Sign out
          </button>
        </form>
      )}
      <ContactPortalPage
        {...host}
        organizationId={organizationId}
        path={path}
        searchParams={query}
        baseHref={baseHref}
        linkStatus={query.link === 'invalid' ? 'invalid' : undefined}
      />
    </>
  )
}
