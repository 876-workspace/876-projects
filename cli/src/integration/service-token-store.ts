import { createHash } from 'node:crypto'
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

import { SERVICE_TOKEN_HEADER } from '@876/projects/shared/core/service-auth/claims'
import type {
  ServiceCredential,
  ServiceTokenStore,
} from '@876/projects/shared/core/service-auth/client'

type Token = NonNullable<Awaited<ReturnType<ServiceTokenStore['read']>>>

export function serviceTokenCachePath(homeDir: string): string {
  return join(homeDir, '.config', '876', 'service-tokens.json')
}

/**
 * Persists issued service tokens so each short-lived hook process reuses one
 * instead of exchanging a new token. Entries are keyed by API base URL and a
 * hash of the credential, never the credential itself. File mode 0600.
 */
export function createFileServiceTokenStore(options: {
  homeDir: string
  baseUrl: string
  secretKey: string
  now?: () => number
}): ServiceTokenStore {
  const path = serviceTokenCachePath(options.homeDir)
  const now = options.now ?? (() => Math.floor(Date.now() / 1000))
  const identity = createHash('sha256')
    .update(`${options.baseUrl}\n${options.secretKey}`)
    .digest('hex')
  const entryKey = (key: string) =>
    createHash('sha256').update(`${identity}\n${key}`).digest('hex')

  async function load(): Promise<Record<string, Token>> {
    try {
      const raw: unknown = JSON.parse(await readFile(path, 'utf8'))
      return typeof raw === 'object' && raw !== null
        ? (raw as Record<string, Token>)
        : {}
    } catch {
      return {}
    }
  }
  async function save(entries: Record<string, Token>) {
    const live = Object.fromEntries(
      Object.entries(entries).filter(([, t]) => t.expiresAt > now())
    )
    await mkdir(dirname(path), { recursive: true, mode: 0o700 })
    const tmp = `${path}.${process.pid}.tmp`
    await writeFile(tmp, JSON.stringify(live), { mode: 0o600 })
    await chmod(tmp, 0o600)
    await rename(tmp, path)
  }

  return {
    async read(key) {
      const token = (await load())[entryKey(key)]
      return token && typeof token.accessToken === 'string' ? token : null
    },
    async write(key, token) {
      const entries = await load()
      entries[entryKey(key)] = token
      await save(entries)
    },
    async remove(key) {
      const entries = await load()
      if (!(entryKey(key) in entries)) return
      delete entries[entryKey(key)]
      await save(entries)
    },
  }
}

/** On a 401 for a service token, discard it and retry once with a fresh one. */
export function retryRejectedServiceToken(
  credential: ServiceCredential,
  fetchImpl: typeof fetch,
  audience: Parameters<ServiceCredential['headersFor']>[0] = 'projects'
): typeof fetch {
  return async (input, init) => {
    const response = await fetchImpl(input, init)
    if (response.status !== 401 || !credential.discard) return response
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined)
    )
    const token = headers.get(SERVICE_TOKEN_HEADER)
    if (!token) return response
    await credential.discard(token)
    const fresh = await credential.headersFor(audience)
    const next = fresh.data?.[SERVICE_TOKEN_HEADER]
    if (!next || next === token) return response
    init?.signal?.throwIfAborted()
    headers.set(SERVICE_TOKEN_HEADER, next)
    return fetchImpl(input, { ...init, headers })
  }
}
