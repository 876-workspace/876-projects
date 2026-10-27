import { z } from 'zod'

/** Earned evidence only. `at` is the source's recorded Unix-second timestamp. */
export const runMilestoneSchema = z.object({
  kind: z.enum([
    'plan-posted',
    'worker-launched',
    'report-filed',
    'verification-passed',
    'verification-failed',
    'pr-opened',
    'pr-merged',
    'deployed',
  ]),
  at: z.number().int().nonnegative(),
  source: z.object({
    type: z.enum([
      'run-task',
      'execution',
      'execution-report',
      'development-link',
    ]),
    id: z.string(),
    url: z.string(),
  }),
})

export type RunMilestone = z.infer<typeof runMilestoneSchema>
