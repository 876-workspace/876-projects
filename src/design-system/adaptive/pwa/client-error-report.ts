import { z } from 'zod'

import { isConnectionError } from './connection-error'
import { retriesSpent } from './retry-budget'
import { routePattern } from './vitals'

export const CLIENT_ERRORS_ENDPOINT = '/api/client-errors'

const ROUTE = /^\/[\w\-[\]./()@]*$/

/** The route when it can be logged; a path with other characters is dropped. */
export function reportRoute(route: string): string {
  return route.length <= 200 && ROUTE.test(route) ? route : '/unknown'
}

/**
 * One failed page. No user, organization or query string: the route is the
 * pattern (`/issues/[issueRef]`), and the message is cut to its first line.
 */
export const clientErrorSchema = z.strictObject({
  route: z.string().max(200).regex(ROUTE),
  name: z.string().max(80),
  message: z.string().max(300),
  digest: z.string().max(80).optional(),
  kind: z.enum(['connection', 'page']),
  retries: z.number().int().nonnegative(),
  standalone: z.boolean(),
  online: z.boolean(),
  buildId: z.string().max(64),
})

export type ClientErrorReport = z.infer<typeof clientErrorSchema>

/** Drops query strings and everything after the first line. */
export function cleanMessage(message: string): string {
  return (message.split('\n', 1)[0] ?? '')
    .replace(/[?#][^\s)"']*/g, '')
    .slice(0, 300)
}

/**
 * Sends one failure to `/api/client-errors`. It is kept alive past a reload. A
 * dropped connection can lose the report too; the next failure of the same
 * incident reports again with a higher retry count.
 */
export function sendClientError(
  error: Error & { digest?: string },
  params: Record<string, string | string[] | undefined>
): void {
  const report: ClientErrorReport = {
    route: reportRoute(routePattern(window.location.pathname, params)),
    name: String(error.name).slice(0, 80),
    message: cleanMessage(String(error.message)),
    ...(error.digest ? { digest: String(error.digest).slice(0, 80) } : {}),
    kind: isConnectionError(error) ? 'connection' : 'page',
    retries: retriesSpent(),
    standalone:
      window.matchMedia?.('(display-mode: standalone)').matches ?? false,
    online: navigator.onLine,
    buildId: process.env.NEXT_PUBLIC_BUILD_ID ?? 'unknown',
  }
  void fetch(CLIENT_ERRORS_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
    keepalive: true,
  }).catch(() => {})
}
