import { createServiceCredential } from '@876/core/service-auth/client'

import type { Credentials } from './credentials.js'

export interface HookIdentity {
  harness?: string
  model?: string
  reasoningEffort?: string
  role?: string
  source: 'observed'
}
export interface HookTask {
  title: string
  status: 'pending' | 'in_progress' | 'done' | 'skipped'
}
export interface HookSessionApi {
  start(input: {
    title: string
    plan?: string[]
    projectId?: string
    projectKey?: string
    parentSessionId?: string
    identity?: HookIdentity
  }): Promise<{ id: string }>
  update(
    id: string,
    input: { tasks?: HookTask[]; identity?: HookIdentity; note?: string }
  ): Promise<void>
  /** Returns false when the session is already ended (or unknown). */
  isOpen(id: string): Promise<boolean>
  end(id: string, input: { outcome: 'completed'; summary: string }): Promise<void>
}

const REQUEST_TIMEOUT_MS = 1500

/** Direct HTTP client: the server-only `@876/projects` SDK is not usable here. */
export function createHookSessionApi(
  credentials: Credentials,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)
): HookSessionApi {
  const credential = createServiceCredential({
    secretKey: credentials.apiKey,
    apiUrl: credentials.apiUrl,
    fetch: fetchImpl,
  })
  const root = `${credentials.projectsApiUrl.replace(/\/$/, '')}/v1/organizations/${encodeURIComponent(credentials.organizationId)}/delivery/agent-sessions`
  async function call(
    method: 'GET' | 'POST',
    url: string,
    body?: unknown
  ): Promise<Record<string, unknown>> {
    const headers = await credential.headersFor('projects', {
      organizationId: credentials.organizationId,
    })
    if (headers.error || !headers.data)
      throw new Error(headers.error?.message ?? 'credential unavailable')
    const response = await fetchImpl(url, {
      method,
      headers: { ...headers.data, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const payload = (await response.json()) as Record<string, unknown>
    const data = payload.data
    return typeof data === 'object' && data !== null
      ? (data as Record<string, unknown>)
      : payload
  }
  return {
    async start(input) {
      const data = await call('POST', root, input)
      const session = data.session as { id?: unknown } | undefined
      if (typeof session?.id !== 'string') throw new Error('no session id')
      return { id: session.id }
    },
    async update(id, input) {
      await call('POST', `${root}/${encodeURIComponent(id)}/update`, input)
    },
    async isOpen(id) {
      try {
        const data = await call('GET', `${root}/${encodeURIComponent(id)}`)
        return data.endedAt == null && data.state !== 'ended'
      } catch {
        return false
      }
    },
    async end(id, input) {
      await call('POST', `${root}/${encodeURIComponent(id)}/end`, input)
    },
  }
}
