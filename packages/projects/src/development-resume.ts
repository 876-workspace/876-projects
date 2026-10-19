import { z } from 'zod'
import {
  issueSchema,
  runSchema,
  issuePlanSchema,
  commentSchema,
  runTaskSchema,
  runTaskAttemptSchema,
} from './types'
import { runtimeSelectionInputSchema } from './ai-execution-runtime'

export const developmentResumeInputSchema = z.strictObject({
  ref: z.string().trim().min(1).max(200).optional(),
  runId: z.string().trim().min(1).max(200).optional(),
  executionId: z.string().trim().min(1).max(200).optional(),
  sourceRef: z.string().trim().min(1).max(300).optional(),
  repositoryId: z.string().trim().min(1).max(200).optional(),
  workingBranch: z.string().trim().min(1).max(300).optional(),
  nativeSession: z.strictObject({
    harness: z.string().trim().min(1).max(100),
    sessionId: z.string().trim().min(1).max(300),
  }),
  runtime: runtimeSelectionInputSchema.optional(),
  knownContextVersion: z.string().max(4000).optional(),
})

function section<T extends z.ZodType>(data: T) {
  return z.object({
    authoritative: z.boolean(),
    included: z.boolean(),
    truncated: z.boolean(),
    count: z.number().int().nonnegative().nullable(),
    returned: z.number().int().nonnegative(),
    continuationCursor: z.string().nullable(),
    contentReferences: z.record(z.string(), z.string()).optional(),
    data: data.nullable(),
  })
}

export const developmentResumeSectionsSchema = z.object({
  issue: section(
    issueSchema.pick({
      id: true,
      identifier: true,
      title: true,
      description: true,
      status: true,
      priority: true,
      blocked: true,
    })
  ),
  plan: section(
    issuePlanSchema.pick({
      id: true,
      revisionId: true,
      title: true,
      bodyMarkdown: true,
      updatedAt: true,
      contentFormat: true,
    })
  ),
  tasks: section(
    z.object({
      counts: z.record(z.string(), z.number().int().nonnegative()),
      open: z.array(
        runTaskSchema
          .pick({ id: true, title: true, revision: true, blockingReason: true })
          .extend({ status: runTaskAttemptSchema.shape.status })
      ),
      nativeSync: z.object({
        status: z.enum(['healthy', 'degraded', 'unsupported']),
        blocking: z.literal(false),
        warning: z.string().nullable(),
      }),
    })
  ),
  verification: section(
    z.object({
      policy: z.enum(['off', 'recommended', 'required']),
      required: z.number(),
      passed: z.number(),
      failed: z.number(),
      pending: z.number(),
      pendingItems: z.array(z.object({ id: z.string(), name: z.string() })),
    })
  ),
  latestReport: section(
    z.object({
      id: z.string(),
      executionId: z.string(),
      summary: z.string(),
      createdAt: z.number(),
    })
  ),
  comments: section(
    z.array(commentSchema.pick({ id: true, body: true, updatedAt: true }))
  ),
  attachments: section(
    z.array(
      z.object({
        fileId: z.string(),
        name: z.string(),
        contentType: z.string(),
        sizeBytes: z.number().nullable(),
      })
    )
  ),
  discussions: section(
    z.array(
      z.object({ id: z.string(), title: z.string(), summary: z.string() })
    )
  ),
  dependencies: section(
    z.array(
      z.object({
        id: z.string(),
        fromType: z.string(),
        fromId: z.string(),
        toType: z.string(),
        toId: z.string(),
      })
    )
  ),
})

export const developmentResumeResultSchema = z.object({
  object: z.literal('projects.development-resume'),
  status: z.enum([
    'ready',
    'ambiguous',
    'terminal',
    'not-found',
    'authorization-required',
    'runtime-repair-required',
    'runtime-busy',
  ]),
  code: z
    .enum([
      'projects/resume-assignment-not-found',
      'projects/resume-assignment-ambiguous',
      'projects/resume-run-terminal',
      'projects/resume-authorization-required',
      'projects/resume-presence-degraded',
      'projects/resume-runtime-busy',
    ])
    .nullable(),
  blocking: z.boolean(),
  retryable: z.boolean(),
  nextAction: z.enum([
    'inspect_repository',
    'select_assignment',
    'new_run',
    'authorize',
    'runtime_repair',
    'wait_for_runtime_owner',
  ]),
  candidates: z.array(
    z.object({ runId: z.string(), issueId: z.string(), number: z.number() })
  ),
  assignment: z
    .object({
      project: z.object({ id: z.string(), key: z.string(), name: z.string() }),
      run: runSchema.pick({
        id: true,
        number: true,
        status: true,
        strategy: true,
        baseBranch: true,
        workingBranch: true,
        issueId: true,
        planId: true,
        planRevisionId: true,
      }),
    })
    .nullable(),
  runtime: z
    .object({
      authoritative: z.literal(true),
      harnessSessionId: z.string(),
      executionId: z.string(),
      executionStatus: z.string(),
      reusedExecution: z.boolean(),
      predecessorExecutionId: z.string().nullable(),
      admission: z.string(),
      presence: z.enum(['live', 'offline']),
      observedAt: z.number().nullable(),
    })
    .nullable(),
  contextVersion: z.string().nullable(),
  contextCompleteness: z.enum(['complete', 'partial']),
  delta: z.boolean(),
  unchanged: z.array(z.string()),
  implementationContext: developmentResumeSectionsSchema.partial(),
  warnings: z.array(
    z.object({
      code: z.string(),
      message: z.string(),
      blocking: z.literal(false),
      retryable: z.literal(false),
    })
  ),
  doNotRepeat: z.array(z.string()),
})

export type DevelopmentResumeInput = z.infer<
  typeof developmentResumeInputSchema
>
export type DevelopmentResumeResult = z.infer<
  typeof developmentResumeResultSchema
>
export type DevelopmentResumeSections = z.infer<
  typeof developmentResumeSectionsSchema
>
