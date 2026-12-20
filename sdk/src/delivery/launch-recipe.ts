import { z } from 'zod'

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
