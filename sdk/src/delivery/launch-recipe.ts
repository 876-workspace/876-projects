import { z } from 'zod'

/**
 * The only reasons a delegation on the Rex recipe path may be refused.
 * Usage, quota, memory, CPU, worker count and fleet readings are advice and
 * surface as warnings. Adding quota, memory or capacity here needs a new
 * Decision (D17, D18).
 */
export type DelegationRejectReason =
  | 'unauthorized'
  | 'invalid-config'
  | 'invalid-credentials'

export const DELEGATION_REJECT_REASONS: readonly DelegationRejectReason[] = [
  'unauthorized',
  'invalid-config',
  'invalid-credentials',
]

/** A refusal on the recipe path. `reason` accepts only DelegationRejectReason. */
export class DelegationRejectedError extends Error {
  constructor(
    public readonly reason: DelegationRejectReason,
    message: string
  ) {
    super(message)
    this.name = 'DelegationRejectedError'
  }
}

export const launchRecipeSchema = z.object({
  executionId: z.string(),
  label: z.string(),
  machine: z.string(),
  runtime: z.enum(['rex', 't3', 'none']),
  cwd: z.string(),
  command: z.array(z.string()),
  envFile: z.string(),
  after: z.array(z.string()).default([]),
  route: z.object({
    harness: z.string(),
    model: z.string(),
    effort: z.string().nullable(),
    account: z.string(),
  }),
  /** Advice that never blocked the launch, such as low live memory. */
  warnings: z.array(z.string()).default([]),
  checks: z.array(
    z.object({
      name: z.string(),
      ok: z.boolean(),
      message: z.string().nullable(),
    })
  ),
  advice: z.object({
    usage: z.array(
      z.object({
        account: z.string(),
        window: z.string(),
        usedPercent: z.number().nullable(),
        state: z.enum(['available', 'low', 'exhausted', 'unknown']),
        readAt: z.string().nullable(),
        stale: z.boolean(),
      })
    ),
    machine: z.object({
      availableMemoryMb: z.number(),
      readAt: z.string(),
      runningWorkers: z.number(),
    }),
    suggestion: z.string().nullable(),
  }),
})

export type LaunchRecipe = z.infer<typeof launchRecipeSchema>

/** Fields that must be prepared on the target machine. Projects supplies the
 * execution label and recorded dependencies when it assembles the recipe. */
export const launchRecipeInputSchema = launchRecipeSchema.omit({
  label: true,
  after: true,
})

export type LaunchRecipeInput = z.infer<typeof launchRecipeInputSchema>
