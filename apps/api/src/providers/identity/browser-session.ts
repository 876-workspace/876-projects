import type { IdentityProvider } from '@876/projects/providers'

/**
 * Server-facing identity contract for browser sessions. The web app sends
 * the browser's cookies to `GET /identity/session`; the selected identity
 * provider decides which cookie carries a session and how it is verified.
 * A hosted provider package implements `resolveBrowserSession`; the local
 * provider signs in through `/local/auth/session` instead and omits it.
 */
export type BrowserSession = {
  user: {
    id: string
    email: string
    accountType?: string
    orgId: string | null
    firstName?: string | null
    lastName?: string | null
    avatar: string | null
  }
  accessToken?: string
}

export type BrowserSessionCookies = (name: string) => string | undefined

export type BrowserSessionIdentity = {
  resolveBrowserSession(
    cookies: BrowserSessionCookies
  ): Promise<BrowserSession | null>
}

export function browserSessionResolver(
  identity: IdentityProvider
): BrowserSessionIdentity['resolveBrowserSession'] | null {
  const resolve = (identity as Partial<BrowserSessionIdentity>)
    .resolveBrowserSession
  return typeof resolve === 'function' ? resolve.bind(identity) : null
}

/** Parses a Cookie request header into a name lookup. */
export function parseCookieHeader(
  header: string | undefined
): BrowserSessionCookies {
  const values = new Map<string, string>()
  for (const part of (header ?? '').split(';')) {
    const index = part.indexOf('=')
    if (index <= 0) continue
    const name = part.slice(0, index).trim()
    if (!name || values.has(name)) continue
    const raw = part.slice(index + 1).trim()
    try {
      values.set(name, decodeURIComponent(raw))
    } catch {
      values.set(name, raw)
    }
  }
  return (name) => values.get(name)
}
