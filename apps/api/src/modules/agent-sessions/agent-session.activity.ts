import type { Request, Response, NextFunction } from 'express'

import { keepAlive } from '../../http/shared-cache.js'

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

/**
 * Records that a session was heard from, once its call was answered below
 * status 400, so a call that a later check refuses changes no time. Never delays
 * or fails the request.
 */
export function createAgentSessionActivity(
  dependencies = defaultDependencies,
  clock = Date.now
) {
  const touched = new Map<string, number>()
  const record = async (organizationId: string, id: string) => {
    try {
      const key = `${organizationId}:${id}`
      const timestamp = clock()
      if (touched.has(key) && timestamp - touched.get(key)! < 15_000) return
      // Bound memory even when callers send many unknown ids.
      if (touched.size >= 10_000)
        for (const [entry, at] of touched)
          if (timestamp - at >= 15_000) touched.delete(entry)
      if (touched.size >= 10_000 && !touched.has(key)) return
      touched.set(key, timestamp)
      const tenant = await dependencies.resolveTenant(organizationId)
      if (tenant) await dependencies.touch(tenant.id, id)
    } catch {
      /* Activity must never affect the authenticated request. */
    }
  }
  return (req: Request, res: Response | undefined, next: NextFunction) => {
    const id = req.header('x-876-agent-session')?.trim()
    const organizationId = extractOrganizationId(req)
    if (id && organizationId)
      res?.once('finish', () => {
        if (res.statusCode < 400) void keepAlive(record(organizationId, id))
      })
    next()
  }
}
export const agentSessionActivity = createAgentSessionActivity()
