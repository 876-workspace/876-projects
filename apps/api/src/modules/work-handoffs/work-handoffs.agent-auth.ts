import type { NextFunction, Request, Response } from 'express'
import { organizationModules } from '../../http/module-access.js'
import { sendProjectsError, sendProjectsResult } from '../../http/result.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { resolveEnabledTenant } from '../delivery/index.js'
import {
  countAgentRequest,
  findHandoffByKeyHash,
} from './work-handoffs.agent-repository.js'
import { HANDOFF_KEY_PREFIX, hashHandoffKey } from './work-handoffs.key.js'

const RATE_LIMIT = { requests: 60, seconds: 60 }
/** A finished handoff can still be read, and its reports corrected, for a day. */
const FINISHED_GRACE_SECONDS = 86_400n

/** The handoff a valid key belongs to. Every agent route works only inside it. */
export type HandoffAgent = {
  tenantId: string
  organizationId: string
  handoffId: string
  keyHash: string
}

type KeyState = {
  status: string
  closeReason: string | null
  closedAt: bigint | null
  keyHash: string | null
  keyExpiresAt: bigint | null
  keyRevokedAt: bigint | null
}

/** Whether a key works at `timestamp`. Checked again once the handoff is locked. */
export function keyWorks(
  handoff: KeyState,
  keyHash: string,
  timestamp: bigint,
  allowFinished: boolean
): boolean {
  if (handoff.keyHash !== keyHash || handoff.keyRevokedAt !== null) return false
  if (handoff.keyExpiresAt === null || handoff.keyExpiresAt <= timestamp)
    return false
  if (handoff.status === 'open') return true
  return (
    allowFinished &&
    handoff.closeReason === 'finished' &&
    handoff.closedAt !== null &&
    timestamp < handoff.closedAt + FINISHED_GRACE_SECONDS
  )
}

function bearerKey(req: Request): string | null {
  const [scheme, key, ...rest] = (req.get('authorization') ?? '')
    .trim()
    .split(/\s+/)
  if (scheme?.toLowerCase() !== 'bearer' || rest.length) return null
  return key?.startsWith(HANDOFF_KEY_PREFIX) ? key : null
}

/** Only reading and replacing a report go on after the last item is finished. */
function allowsFinished(req: Request): boolean {
  return req.method === 'GET' || /^\/items\/[^/]+\/finish\/?$/i.test(req.path)
}

/**
 * The first step of every `/handoff` route. A caller without a working key
 * gets one answer, whatever is wrong with the key.
 */
export async function requireHandoffKey(
  req: Request,
  res: Response,
  next: NextFunction
) {
  res.setHeader('Cache-Control', 'no-store')
  const key = bearerKey(req)
  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const handoff = key ? await findHandoffByKeyHash(hashHandoffKey(key)) : null
  if (
    !key ||
    !handoff ||
    !keyWorks(handoff, hashHandoffKey(key), timestamp, allowsFinished(req))
  )
    return sendProjectsError(res, 'projects/handoff-key-invalid')

  const { organizationId } = handoff.tenant
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return sendProjectsResult(res, tenant)
  const modules = await organizationModules(organizationId)
  if (!modules) return sendProjectsError(res, 'projects/identity-unavailable')
  if (!modules.includes('delivery'))
    return sendProjectsError(res, 'projects/forbidden')

  const counted = await countAgentRequest(
    handoff.tenantId,
    handoff.id,
    timestamp,
    RATE_LIMIT
  )
  if (!counted.allowed) {
    const wait = counted.windowAt + BigInt(RATE_LIMIT.seconds) - timestamp
    res.setHeader('Retry-After', String(wait > 0n ? wait : 1n))
    return sendProjectsError(res, 'projects/rate-limited')
  }
  res.locals.handoffAgent = {
    tenantId: handoff.tenantId,
    organizationId,
    handoffId: handoff.id,
    keyHash: hashHandoffKey(key),
  } satisfies HandoffAgent
  next()
}

export function handoffAgent(res: Response): HandoffAgent {
  return res.locals.handoffAgent as HandoffAgent
}
