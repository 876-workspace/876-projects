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
  return async (
    req: Request,
    _res: Response | undefined,
    next: NextFunction
  ) => {
    try {
      const id = req.header('x-876-agent-session')?.trim()
      const organizationId = extractOrganizationId(req)
      if (id && organizationId) {
        const key = `${organizationId}:${id}`
        const timestamp = clock()
        if (!touched.has(key) || timestamp - touched.get(key)! >= 15_000) {
          // Bound memory even when callers send many unknown ids.
          if (touched.size >= 10_000)
            for (const [entry, at] of touched)
              if (timestamp - at >= 15_000) touched.delete(entry)
          if (touched.size >= 10_000 && !touched.has(key)) return next()
          touched.set(key, timestamp)
          let timer: ReturnType<typeof setTimeout> | undefined
          try {
            await Promise.race([
              Promise.resolve().then(async () => {
                const tenant = await dependencies.resolveTenant(organizationId)
                if (tenant) await dependencies.touch(tenant.id, id)
              }),
              new Promise<void>((resolve) => {
                timer = setTimeout(resolve, 300)
              }),
            ])
          } finally {
            clearTimeout(timer)
          }
        }
      }
    } catch {
      /* Activity must never affect the authenticated request. */
    }
    next()
  }
}
export const agentSessionActivity = createAgentSessionActivity()
