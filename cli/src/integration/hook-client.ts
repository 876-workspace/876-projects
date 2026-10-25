import {
  createProjectsClient,
  createProjectsServiceCredential,
} from '@876/projects'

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
  end(
    id: string,
    input: { outcome: 'completed'; summary: string }
  ): Promise<void>
}

const REQUEST_TIMEOUT_MS = 1500

/** Harness hooks use the same Projects SDK as the web and MCP adapters. */
export function createHookSessionApi(
  credentials: Credentials,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)
): HookSessionApi {
  const credential = createProjectsServiceCredential({
    secretKey: credentials.apiKey,
    baseUrl: credentials.projectsApiUrl,
    fetch: fetchImpl,
  })
  const projects = createProjectsClient({
    baseUrl: credentials.projectsApiUrl,
    credential,
    fetch: fetchImpl,
  })
  const org = credentials.organizationId
  const options = () => ({ signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  function unwrap<T>(result: {
    data: T | null
    error: { message: string } | null
  }): T {
    if (result.error || result.data === null)
      throw new Error(result.error?.message ?? 'Projects returned no data')
    return result.data
  }
  return {
    async start(input) {
      const data = unwrap(
        await projects.agentSessions.start(org, input, options())
      )
      return { id: data.session.id }
    },
    async update(id, input) {
      unwrap(await projects.agentSessions.update(org, id, input, options()))
    },
    async isOpen(id) {
      const result = await projects.agentSessions.retrieve(org, id, options())
      if (result.error || !result.data) return false
      return result.data.endedAt == null && result.data.state !== 'ended'
    },
    async end(id, input) {
      unwrap(await projects.agentSessions.end(org, id, input, options()))
    },
  }
}
