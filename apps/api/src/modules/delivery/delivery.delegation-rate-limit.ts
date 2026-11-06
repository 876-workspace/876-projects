import type { NextFunction, Request, Response } from 'express'

import { sendProjectsError } from '../../http/result.js'

const RATE_LIMIT_WINDOW_MS = 60_000

export const DELEGATION_RATE_LIMITS = {
  issue: 120,
  verify: 600,
  revoke: 120,
  purge: 60,
} as const

export type DelegationRateOperation = keyof typeof DELEGATION_RATE_LIMITS

type RateBucket = { windowStart: number; count: number }

const rateBuckets = new Map<string, RateBucket>()

export function resetDelegationRateLimits(): void {
  rateBuckets.clear()
}

export function checkDelegationRateLimit(
  organizationId: string,
  operation: DelegationRateOperation,
  nowMs: number = Date.now()
): boolean {
  const key = `${organizationId}:${operation}`
  const limit = DELEGATION_RATE_LIMITS[operation]
  const bucket = rateBuckets.get(key)
  if (!bucket || nowMs - bucket.windowStart >= RATE_LIMIT_WINDOW_MS) {
    rateBuckets.set(key, { windowStart: nowMs, count: 1 })
    return true
  }
  bucket.count += 1
  return bucket.count <= limit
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
