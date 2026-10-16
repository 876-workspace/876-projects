import { z } from 'zod'

/**
 * Server-derived attach facts (Phase 1 worker self-attach). The worker
 * asserts only its delegation token and native session id; every field
 * here is server truth, and the broker stores it verbatim as the session
 * binding. The plaintext credential is returned once and never logged.
 */
export const attachFactsSchema = z.strictObject({
  organizationId: z.string().min(1),
  projectId: z.string().min(1),
  runId: z.string().min(1),
  executionId: z.string().min(1),
  harnessSessionId: z.string().min(1),
  harnessKey: z.string().min(1),
  observerId: z.string().min(1),
  observerIncarnation: z.string().min(1),
  capabilityRevision: z.number().int().nonnegative(),
  credential: z.string().min(1),
})
export type AttachFacts = z.infer<typeof attachFactsSchema>
