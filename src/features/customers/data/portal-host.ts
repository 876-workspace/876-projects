import 'server-only'

import { cookies } from 'next/headers'
import { createProjectsServiceClient } from '@876/projects/service'
import { getServiceCredential } from '@/lib/clients/credential'
import { projectsApiUrl } from '@/lib/configuration'

export const CONTACT_COOKIE = 'projects-contact-session'

export function contactPortalHref(organizationId: string) {
  return `/portal/contact/${encodeURIComponent(organizationId)}`
}

export function contactPortalClient() {
  return createProjectsServiceClient({
    baseUrl: projectsApiUrl(),
    credential: getServiceCredential(),
  })
}

export async function resolvePortalHost() {
  return {
    client: contactPortalClient(),
    sessionToken: (await cookies()).get(CONTACT_COOKIE)?.value ?? null,
  }
}
