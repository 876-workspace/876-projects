import type { Prisma } from '../../db/generated/prisma/client.js'

/** Runtime provider of a cloud agent's session. 876 cannot see its process. */
export const HANDOFF_RUNTIME_PROVIDER = 'handoff'

/**
 * Every job that ends sessions or releases claims for being silent applies one
 * of these two: a cloud agent has no process or heartbeat, and is often quiet
 * for hours. Its session ends with its handoff item or its Run instead.
 */
export const exceptHandoffSessions = {
  runtimeBinding: { isNot: { provider: HANDOFF_RUNTIME_PROVIDER } },
} satisfies Prisma.ExecutionWhereInput

export function isHandoffSession(execution: {
  runtimeBinding: { provider: string } | null
}): boolean {
  return execution.runtimeBinding?.provider === HANDOFF_RUNTIME_PROVIDER
}
