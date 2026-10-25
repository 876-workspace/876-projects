import { providers } from '../providers/index.js'
import type { IdentityProvider } from '../providers/identity/types.js'
import { getLogger } from './logger.js'
import { serviceCredential } from './service-credential.js'

const log = getLogger('module-access')
let workspace: ReturnType<IdentityProvider['createWorkspaceClient']> | undefined

function getWorkspace() {
  workspace ??= providers.identity.createWorkspaceClient({
    baseUrl: process.env.API_URL,
    credential: serviceCredential(),
    fetch: (url, options) =>
      fetch(url, {
        ...options,
        signal: options?.signal
          ? AbortSignal.any([options.signal, AbortSignal.timeout(10_000)])
          : AbortSignal.timeout(10_000),
      }),
  })
  return workspace
}

/** Service-side commercial resolution uses Core, never caller-attested modules. */
export async function resolveCommercialModules(
  organizationId: string
): Promise<string[] | null> {
  try {
    const client = getWorkspace()
    const subscription = await client.apps.entitlements.retrieve({
      organizationId,
      appSlug: '876-projects',
    })
    if (subscription.error)
      return subscription.error.code === 'subscription/not-found' ? [] : null
    const modules = await client.modules.entitlements.list(
      organizationId,
      subscription.data.app_id
    )
    if (modules.error) return null
    return modules.data.data.map((module) => module.key)
  } catch (error) {
    log.error(
      {
        errorType:
          error instanceof Error ? error.constructor.name : typeof error,
      },
      'projects-module-resolution-failed'
    )
    return null
  }
}
