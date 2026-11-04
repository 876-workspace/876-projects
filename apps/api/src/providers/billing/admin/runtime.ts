import { resolveClientBaseUrl } from '@876/projects/shared/core/client/index'

import type { AdminClientOptions } from './types.js'

const AdminBaseUrlEnvKeys = ['BILLING_API_URL', 'BILLING_URL'] as const

function resolveBaseUrl(baseUrl?: string): string {
  const configured = resolveClientBaseUrl(baseUrl, AdminBaseUrlEnvKeys)

  return (configured ?? 'http://localhost:4004').replace(/\/$/, '')
}

/** Builds the runtime shared by Billing administration resources. */
export function buildAdminRuntime(options: AdminClientOptions) {
  return {
    baseUrl: resolveBaseUrl(options.baseUrl),
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    credential: options.credential,
    requestId: options.requestId,
  }
}

export type AdminRuntime = ReturnType<typeof buildAdminRuntime>
