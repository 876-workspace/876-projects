import { localDirectoryFetch } from './local-directory.js'
import type { IdentityProvider } from '@876/projects/providers'

type Platform = ReturnType<IdentityProvider['createPlatformClient']>
type Workspace = ReturnType<IdentityProvider['createWorkspaceClient']>

/** In-process directory read: no network, no credentials. */
async function read(
  path: string,
  query: Record<string, string | number | undefined> = {}
) {
  const url = new URL(path, 'http://projects.local')
  for (const [key, value] of Object.entries(query))
    if (value !== undefined) url.searchParams.set(key, String(value))
  return (await (await localDirectoryFetch(url)).json()) as never
}
const segment = encodeURIComponent

/** Local directory clients over the in-process directory (`local-directory.ts`). */
export const localPlatformClient: Platform = {
  users: {
    retrieve: ({ id }: { id: string }) => read(`/users/${segment(id)}`),
  },
  memberships: {
    list: (input: {
      organizationId: string
      userId?: string
      limit?: number
    }) =>
      read('/memberships', {
        organization_id: input.organizationId,
        user_id: input.userId,
        limit: input.limit,
      }),
  },
  features: {
    evaluate: (input: { organizationId: string }) =>
      read('/features/evaluate', { organization_id: input.organizationId }),
  },
}

export const localWorkspaceClient: Workspace = {
  apps: {
    entitlements: {
      retrieve: (input: { organizationId: string; appSlug: string }) =>
        read(
          `/organizations/${segment(input.organizationId)}/apps/by-slug/${segment(input.appSlug)}`
        ),
    },
    resourceEntitlements: {
      retrieve: (input: { organizationId: string; appSlug: string }) =>
        read(
          `/organizations/${segment(input.organizationId)}/apps/by-slug/${segment(input.appSlug)}/resource-entitlements`
        ),
    },
  },
  modules: {
    entitlements: {
      list: (organizationId: string, appId: string) =>
        read('/modules/entitlements', {
          organization_id: organizationId,
          appId,
        }),
    },
  },
}
