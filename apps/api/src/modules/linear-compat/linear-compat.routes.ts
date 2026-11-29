import { Router } from 'express'
import type { NextFunction, Request, Response } from 'express'

import { requireModules } from '../../http/module-access.js'
import { requireIntegrationClient } from '../integration/index.js'
import { getIntegrationContext } from '../integration/index.js'
import * as controller from './linear-compat.controller.js'

/** Linear clients send `Authorization: <key>`; 876 verifies it as `Bearer <token>`. */
function normalizeAuthorization(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const header = req.header('authorization')?.trim()
  if (header && !/^bearer\s/i.test(header))
    req.headers.authorization = `Bearer ${header}`
  else if (header) req.headers.authorization = `Bearer ${header.slice(7).trim()}`
  next()
}

/** The tenant comes only from the verified credential, never the request. */
function bindCredentialTenant(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const context = getIntegrationContext(req)
  if (context) req.params.organizationId = context.organizationId
  next()
}

export const LINEAR_COMPAT_MODULE = 'integrations'
export const LINEAR_COMPAT_PATH = '/compat/linear/v1/graphql'

export function createLinearCompatRouter(): Router {
  const router = Router()
  router.post(
    LINEAR_COMPAT_PATH,
    normalizeAuthorization,
    requireIntegrationClient,
    bindCredentialTenant,
    requireModules(LINEAR_COMPAT_MODULE),
    controller.postGraphql
  )
  return router
}
