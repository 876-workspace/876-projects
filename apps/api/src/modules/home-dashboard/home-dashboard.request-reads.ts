import type { NextFunction, Request, Response } from 'express'

import { requestModules } from '../../http/module-access.js'
import { resolveTenant } from '../tenants/index.js'

/**
 * Starts the reads that the access check and the answer both wait for, so they
 * run together instead of one after the other. Mount it after authentication.
 * Each is remembered for the request: whoever needs it awaits the same read,
 * and gets its failure there.
 */
export function startRequestReads(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  const { organizationId } = req.params
  if (typeof organizationId === 'string') {
    // Entitlements and the tenant do not need each other; the module rows
    // that need both then start as soon as the entitlements answer.
    resolveTenant(organizationId).catch(() => {})
    requestModules(req).catch(() => {})
  }
  next()
}
