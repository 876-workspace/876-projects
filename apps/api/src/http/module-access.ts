import type { Request, Response, NextFunction } from 'express'
import { resolveModuleEntitlements } from '../platform/module-entitlements.js'
import { effectiveModules } from '../modules/module-state/index.js'
import { sendProjectsError } from './result.js'
import { isOperatorRead } from './authority.js'

/** The modules an organization may use now; null when that cannot be resolved. */
export async function organizationModules(
  organizationId: string
): Promise<string[] | null> {
  const entitled = await resolveModuleEntitlements(organizationId)
  if (!entitled) return null
  if (entitled.length === 0) return []
  const result = await effectiveModules(organizationId, entitled)
  return result.error ? null : result.data
}

const resolutions = new WeakMap<Request, Promise<string[] | null>>()

export function requestModules(req: Request): Promise<string[] | null> {
  let pending = resolutions.get(req)
  if (!pending) {
    pending = (async () => {
      const organizationId = req.params.organizationId
      if (typeof organizationId !== 'string') return null
      return organizationModules(organizationId)
    })()
    resolutions.set(req, pending)
  }
  return pending
}

export function requireModules(...modules: string[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (isOperatorRead(req, res)) return next()
    const effective = await requestModules(req)
    if (!effective)
      return sendProjectsError(res, 'projects/identity-unavailable')
    if (!modules.every((module) => effective.includes(module)))
      return sendProjectsError(res, 'projects/forbidden')
    next()
  }
}
