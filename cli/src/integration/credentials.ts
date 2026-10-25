import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { createProjectsServiceCredential } from '@876/projects'

export const DEFAULT_API_URL = 'https://876-projects-api.vercel.app'
export const DEFAULT_PROJECTS_API_URL = 'https://876-projects-api.vercel.app'

export interface Credentials {
  apiKey: string
  apiUrl: string
  projectsApiUrl: string
  organizationId: string
  userId: string
  projectKey?: string
}

export function credentialsPath(homeDir: string): string {
  return join(homeDir, '.config', '876', 'credentials.json')
}

export async function readCredentials(
  homeDir: string
): Promise<Credentials | null> {
  try {
    const raw: unknown = JSON.parse(
      await readFile(credentialsPath(homeDir), 'utf8')
    )
    if (typeof raw !== 'object' || raw === null) return null
    const r = raw as Record<string, unknown>
    const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
    const apiKey = str(r.apiKey)
    const organizationId = str(r.organizationId)
    if (!apiKey || !organizationId) return null
    return {
      apiKey,
      organizationId,
      apiUrl: str(r.apiUrl) || DEFAULT_API_URL,
      projectsApiUrl: str(r.projectsApiUrl) || DEFAULT_PROJECTS_API_URL,
      userId: str(r.userId),
      ...(str(r.projectKey) ? { projectKey: str(r.projectKey) } : {}),
    }
  } catch {
    return null
  }
}

export async function writeCredentials(
  homeDir: string,
  credentials: Credentials
): Promise<string> {
  const path = credentialsPath(homeDir)
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(credentials, null, 2)}\n`, {
    mode: 0o600,
  })
  await chmod(path, 0o600)
  return path
}

/** Validate a platform key by performing the service-token exchange. */
export async function validatePlatformKey(
  input: {
    apiKey: string
    apiUrl: string
    projectsApiUrl?: string
    organizationId: string
  },
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!input.apiKey.startsWith('876_sk_'))
    return { ok: false, error: 'expected a platform key starting with 876_sk_' }
  try {
    const credential = createProjectsServiceCredential({
      secretKey: input.apiKey,
      baseUrl: input.projectsApiUrl ?? input.apiUrl,
      fetch: fetchImpl,
    })
    const result = await credential.headersFor('projects', {
      organizationId: input.organizationId,
    })
    if (result.error || !result.data)
      return {
        ok: false,
        error: result.error?.message ?? 'token exchange failed',
      }
    return { ok: true }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'token exchange failed',
    }
  }
}
