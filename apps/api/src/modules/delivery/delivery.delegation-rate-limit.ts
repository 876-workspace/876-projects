import type { NextFunction, Request, Response } from 'express'

import { sendProjectsError } from '../../http/result.js'
import { RateBuckets } from '../../platform/rate-buckets.js'

const RATE_LIMIT_WINDOW_MS = 60_000

export const DELEGATION_RATE_LIMITS = {
  issue: 120,
  verify: 600,
  revoke: 120,
  purge: 60,
} as const

export type DelegationRateOperation = keyof typeof DELEGATION_RATE_LIMITS

const rateBuckets = new RateBuckets(RATE_LIMIT_WINDOW_MS)

export function resetDelegationRateLimits(): void {
  rateBuckets.clear()
}

export function checkDelegationRateLimit(
  organizationId: string,
  operation: DelegationRateOperation,
  nowMs: number = Date.now()
): boolean {
  const key = `${organizationId}:${operation}`
  return rateBuckets.allow(key, DELEGATION_RATE_LIMITS[operation], nowMs)
}

export function delegationRateLimit(operation: DelegationRateOperation) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const organizationId =
      typeof req.params.organizationId === 'string'
        ? req.params.organizationId
        : 'unknown'
    if (!checkDelegationRateLimit(organizationId, operation)) {
      sendProjectsError(res, 'projects/rate-limited')
      return
    }
    next()
  }
}
