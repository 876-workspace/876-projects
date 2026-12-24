import type { NextFunction, Request, Response } from 'express'

import { sendProjectsError } from '../../http/result.js'
import { validateObserverCredential } from './runtime.observer.service.js'

export const RUNTIME_OBSERVER_KEY = 'runtimeObserver'

export type RuntimeObserverPrincipal = {
  credentialId: string
  observerInstanceId: string
  tenantId: string
  rawToken: string
}

export function runtimeObserverPrincipal(
  res: Response
): RuntimeObserverPrincipal {
  return (res.locals as Record<string, RuntimeObserverPrincipal>)[
    RUNTIME_OBSERVER_KEY
  ]
}

/**
 * Observer-credential gate for runtime ingestion routes. The short-lived
 * observer token is the sole authorization: it is tenant-bound and
 * grants only runtime ingestion for its binding. No commercial module
 * check runs per batch; entitlement was proven when the credential's
 * execution was authorized.
 */
export function requireRuntimeObserver(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  void (async () => {
    try {
      const header = req.headers.authorization ?? ''
      const match = /^Bearer (.+)$/.exec(header.trim())
      if (!match) {
        sendProjectsError(res, 'projects/runtime-credential-invalid')
        return
      }
      const organizationId = (req.params as { organizationId?: string })
        .organizationId
      if (!organizationId) {
        sendProjectsError(res, 'projects/runtime-cross-session-denied')
        return
      }
      const validated = await validateObserverCredential(
        organizationId,
        match[1] as string
      )
      if (validated.error !== null) {
        sendProjectsError(res, validated.error.code)
        return
      }
      res.locals[RUNTIME_OBSERVER_KEY] = {
        credentialId: validated.data.credentialId,
        observerInstanceId: validated.data.observerInstanceId,
        tenantId: validated.data.tenantId,
        rawToken: match[1],
      } satisfies RuntimeObserverPrincipal
      next()
    } catch {
      sendProjectsError(res, 'projects/internal-error')
    }
  })()
}
