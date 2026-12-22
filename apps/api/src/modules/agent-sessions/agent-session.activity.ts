import type { Request, Response, NextFunction } from 'express'

const defaultDependencies = {
  async resolveTenant(organizationId: string): Promise<{ id: string } | null> {
    const { resolveTenant } = await import('../tenants/index.js')
    return resolveTenant(organizationId)
  },
  async touch(tenantId: string, id: string): Promise<unknown> {
    const { touch } = await import('./agent-session.repository.js')
    return touch(tenantId, id)
  },
}

/** One activity write per session per minute is enough for every silence rule. */
const ACTIVITY_INTERVAL_MS = 60_000

const ORGANIZATION_PATH_PATTERN = /(?:^|\/)organizations\/([^/]+)(?:\/|$)/

function extractOrganizationId(req: Request): string | undefined {
  const param = req.params?.organizationId
  if (typeof param === 'string' && param.length > 0) return param
  const rawUrl = req.originalUrl ?? req.url
  if (typeof rawUrl !== 'string' || !rawUrl) return undefined
  const path = rawUrl.split('?')[0] ?? ''
  const match = ORGANIZATION_PATH_PATTERN.exec(path)
  if (!match?.[1]) return undefined
  try {
    return decodeURIComponent(match[1])
  } catch {
    return match[1]
  }
}

export function createAgentSessionActivity(
  dependencies = defaultDependencies,
  clock = Date.now
) {
  const touched = new Map<string, number>()
  /** The key to write under, or null when this session was written recently. */
  const claim = (key: string): string | null => {
    const timestamp = clock()
    if (
      touched.has(key) &&
      timestamp - touched.get(key)! < ACTIVITY_INTERVAL_MS
    )
      return null
    // Bound memory even when callers send many unknown ids.
    if (touched.size >= 10_000)
      for (const [entry, at] of touched)
        if (timestamp - at >= ACTIVITY_INTERVAL_MS) touched.delete(entry)
    if (touched.size >= 10_000 && !touched.has(key)) return null
    touched.set(key, timestamp)
    return key
  }
  return async (
    req: Request,
    res: Response | undefined,
    next: NextFunction
  ) => {
    try {
      const organizationId = extractOrganizationId(req)
      // A worker token names its own session, with or without the header.
      const delegated = res?.locals?.projectsDelegation?.executionId
      const ids = [
        ...new Set(
          [req.header('x-876-agent-session')?.trim(), delegated].filter(
            (id): id is string => typeof id === 'string' && id.length > 0
          )
        ),
      ].filter((id) => organizationId && claim(`${organizationId}:${id}`))
      if (organizationId && ids.length) {
        let timer: ReturnType<typeof setTimeout> | undefined
        try {
          await Promise.race([
            Promise.resolve().then(async () => {
              const tenant = await dependencies.resolveTenant(organizationId)
              if (!tenant) return
              for (const id of ids) await dependencies.touch(tenant.id, id)
            }),
            new Promise<void>((resolve) => {
              timer = setTimeout(resolve, 300)
            }),
          ])
        } finally {
          clearTimeout(timer)
        }
      }
    } catch {
      /* Activity must never affect the authenticated request. */
    }
    next()
  }
}
export const agentSessionActivity = createAgentSessionActivity()
