import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  FINDING_ATTRIBUTIONS,
  FINDING_CATEGORIES,
  FINDING_CAUSES,
  FINDING_DISMISS_REASONS,
  FINDING_SEVERITIES,
  FINDING_STATUSES,
  QUALITY_ROLES,
  REVIEW_VERDICTS,
  findingPatternsSchema,
  modelQualitySchema,
  unreviewedSchema,
  findingEvidenceSchema,
  findingRemediationSchema,
  reviewFindingSchema,
} from '@876/projects/reviews'

import { getCurrentSession } from './agent-session-tools.js'
import {
  effectiveCallerExecutionId,
  requireWriteCapability,
} from './authorization.js'
import type { Config } from './config.js'
import {
  toolError,
  toolSuccess,
  withToolErrorBoundary,
  type ToolResult,
} from './format.js'

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

const CREATE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const

const UPDATE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
} as const

const executionReviewSubmitFindingInputSchema = z
  .object({
    title: z.string().min(1).describe('Short name for the problem.'),
    description: z
      .string()
      .default('')
      .describe(
        'What you observed, what the Brief required instead, and the change needed. Name the file and lines when you know them.'
      ),
    category: z
      .enum(FINDING_CATEGORIES)
      .describe(
        'incorrect-implementation, missing-requirement, missing-test, regression, security, contract-violation, scope-violation, missing-docs, wrong-assumption, environment, maintainability.'
      ),
    severity: z
      .enum(FINDING_SEVERITIES)
      .describe(
        'critical, major, minor or suggestion. critical and major must be resolved or dismissed before an accepted verdict.'
      ),
    cause: z
      .enum(FINDING_CAUSES)
      .default('unknown')
      .describe(
        'implementation, brief_ambiguity, environment, preexisting, review_error or unknown. Say unknown when you cannot tell; do not blame the model by default.'
      ),
    attribution: z
      .enum(FINDING_ATTRIBUTIONS)
      .default('unknown')
      .describe('confirmed, probable or unknown.'),
    evidence: z
      .array(findingEvidenceSchema)
      .default([])
      .describe(
        'File and lines, a revision or diff, a failed verification, an acceptance criterion or a Decision. Only what you observed; leave a revision out when you do not know it.'
      ),
    requirement: z
      .string()
      .optional()
      .describe(
        'The acceptance criterion or Brief sentence the work failed to meet.'
      ),
  })
  .strict()

export const executionReviewSubmitInputSchema = z
  .object({
    execution: z
      .string()
      .trim()
      .min(1)
      .describe('The Execution you are reviewing, not your own.'),
    verdict: z
      .enum(REVIEW_VERDICTS)
      .describe(
        'accepted: the work meets the Brief. changes_requested: corrections are needed. blocked: it cannot be accepted until something outside the work is resolved. inconclusive: the evidence is not enough to decide.'
      ),
    summary: z
      .string()
      .default('')
      .describe('What you checked and what you concluded, in a few sentences.'),
    reviewedRevision: z
      .string()
      .nullable()
      .optional()
      .describe('Git revision or diff reference you reviewed, when known.'),
    criteria: z
      .array(z.string())
      .default([])
      .describe('Acceptance criteria you checked, as written in the Brief.'),
    verificationIds: z
      .array(z.string())
      .default([])
      .describe('Verification records that support this review.'),
    sourceRef: z
      .string()
      .nullable()
      .optional()
      .describe(
        'Your own stable id for this review, so a retry does not create a second one.'
      ),
    findings: z
      .array(executionReviewSubmitFindingInputSchema)
      .default([])
      .describe(
        'One entry per distinct problem. Leave it empty when you found none.'
      ),
  })
  .strict()

export const reviewFindingsListInputSchema = z
  .object({
    execution: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only findings of this reviewed Execution.'),
    brief: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only findings on this Brief.'),
    run: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only findings on Executions of this Run.'),
    status: z
      .enum(FINDING_STATUSES)
      .optional()
      .describe('open, addressed, verified or dismissed.'),
    severity: z
      .enum(FINDING_SEVERITIES)
      .optional()
      .describe('critical, major, minor or suggestion.'),
    category: z
      .enum(FINDING_CATEGORIES)
      .optional()
      .describe('One of the finding categories.'),
    model: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only findings on Executions of this model key.'),
  })
  .strict()

export const findingUpdateInputSchema = z
  .object({
    finding: z.string().trim().min(1).describe('The finding to change.'),
    status: z
      .enum(FINDING_STATUSES)
      .describe(
        'addressed: a corrective attempt fixed it. verified: you confirmed the fix. open: the fix did not work. dismissed: it is not a defect to fix.'
      ),
    note: z
      .string()
      .nullable()
      .optional()
      .describe(
        'What you checked or why you dismissed it. Required to verify without a Verification, and to dismiss.'
      ),
    executionId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe(
        'The Execution that corrected the finding. Required to mark it addressed unless you give a Correction.'
      ),
    verificationId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('The Verification record that proves the fix.'),
    correctionTaskId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      .describe('The Correction that addressed the finding.'),
    dismissReason: z
      .enum(FINDING_DISMISS_REASONS)
      .nullable()
      .optional()
      .describe(
        'review_error, out_of_scope, accepted_risk or duplicate. Required to dismiss.'
      ),
  })
  .strict()

export const correctionCreateInputSchema = z
  .object({
    findings: z
      .array(z.string().trim().min(1))
      .min(1)
      .describe('The findings this Correction addresses, by id.'),
    title: z
      .string()
      .trim()
      .min(1)
      .describe('Short name for the corrective work.'),
    description: z
      .string()
      .default('')
      .describe(
        'Follow the Correction standard: original requirement, actual implementation, defect, source evidence, expected behavior, required correction, verification.'
      ),
  })
  .strict()

function actorOptions(config: Config) {
  const actorExecutionId =
    effectiveCallerExecutionId(config) ?? getCurrentSession()
  return actorExecutionId ? { actorExecutionId } : {}
}

export async function handleExecutionReviewSubmit(
  client: ProjectsOperatorClient,
  config: Config,
  input: z.infer<typeof executionReviewSubmitInputSchema>
): Promise<ToolResult> {
  const denied = requireWriteCapability(config, 'delivery.review')
  if (denied) return denied
  const res = await client.reviews.submit(
    config.organizationId,
    input,
    actorOptions(config)
  )
  if (res.error !== null) return toolError(res.error)
  const payload = {
    reviewId: res.data.review.id,
    findingIds: res.data.findings.map((finding) => finding.id),
    verdict: res.data.review.verdict,
  }
  return toolSuccess(JSON.stringify(payload), payload)
}

export const reviewMachineScanInputSchema = z
  .object({
    execution: z
      .string()
      .trim()
      .min(1)
      .describe('The Execution you are reviewing, not your own.'),
  })
  .strict()

export const reviewMachineScanOutputSchema = z.object({
  created: z.number().int(),
  skipped: z.number().int(),
  reviewId: z.string().nullable(),
})

export async function handleReviewMachineScan(
  client: ProjectsOperatorClient,
  config: Config,
  input: z.infer<typeof reviewMachineScanInputSchema>
): Promise<ToolResult> {
  const denied = requireWriteCapability(config, 'delivery.review')
  if (denied) return denied
  const res = await client.reviews.machineScan(
    config.organizationId,
    input.execution
  )
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(JSON.stringify(res.data), res.data)
}

export const escapedDefectRecordInputSchema = z
  .object({
    issue: z
      .string()
      .trim()
      .min(1)
      .describe('The bug Issue that revealed the defect.'),
    execution: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('The Execution that introduced it, when you know it.'),
    title: z.string().trim().min(1).describe('Short name for the defect.'),
    description: z
      .string()
      .trim()
      .min(1)
      .describe('What went wrong and what the Brief required instead.'),
    introducedInReleaseId: z
      .string()
      .trim()
      .min(1)
      .nullable()
      .optional()
      // TODO(guidance): Parameter description for introducedInReleaseId has no copy in guidance/mcp-tools.md.
      .describe(
        'Optional Release ID that introduced the regression on the linked Issue.'
      ),
  })
  .strict()

export async function handleEscapedDefectRecord(
  client: ProjectsOperatorClient,
  config: Config,
  input: z.infer<typeof escapedDefectRecordInputSchema>
): Promise<ToolResult> {
  const denied = requireWriteCapability(config, 'delivery.review')
  if (denied) return denied
  const res = await client.reviews.escaped.record(
    config.organizationId,
    {
      issueId: input.issue,
      executionId: input.execution,
      title: input.title,
      description: input.description,
      ...(input.introducedInReleaseId !== undefined
        ? { introducedInReleaseId: input.introducedInReleaseId }
        : {}),
    },
    actorOptions(config)
  )
  if (res.error !== null) return toolError(res.error)
  const payload = {
    reviewId: res.data.review.id,
    findingIds: res.data.findings.map((finding) => finding.id),
    verdict: res.data.review.verdict,
  }
  return toolSuccess(JSON.stringify(payload), payload)
}

export const reviewQualityInputSchema = z
  .object({
    since: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only work created at or after this time (ISO 8601).'),
    until: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only work created before this time (ISO 8601).'),
    project: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only work in this Project.'),
    briefSize: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only Briefs of this size: small, medium or large.'),
    briefKind: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only Briefs of this kind.'),
    harness: z.string().trim().min(1).optional().describe('Only this harness.'),
    model: z.string().trim().min(1).optional().describe('Only this model key.'),
    effort: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only this reasoning effort.'),
    guidance: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'Split results by the revision of this guidance slug that each Execution received.'
      ),
    role: z
      .enum(QUALITY_ROLES)
      .optional()
      .describe(
        'originating: the model that did the work. correcting: the model that repaired it.'
      ),
  })
  .strict()

export const reviewUnreviewedInputSchema = z
  .object({
    project: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only Executions in this Project.'),
    since: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only Executions finished at or after this time (ISO 8601).'),
    role: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only Executions with this role.'),
  })
  .strict()

export const reviewPatternsInputSchema = z
  .object({
    since: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Only findings created at or after this time (ISO 8601).'),
    minCount: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe('Smallest number of findings that makes a pattern. Default 3.'),
    minBriefs: z
      .number()
      .int()
      .min(1)
      .optional()
      .describe('Smallest number of distinct Briefs. Default 2.'),
  })
  .strict()

export async function handleReviewPatterns(
  client: ProjectsOperatorClient,
  config: Config,
  input: z.infer<typeof reviewPatternsInputSchema>
): Promise<ToolResult> {
  const res = await client.reviews.patterns(config.organizationId, input)
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(JSON.stringify(res.data), res.data)
}

export async function handleReviewQuality(
  client: ProjectsOperatorClient,
  config: Config,
  input: z.infer<typeof reviewQualityInputSchema>
): Promise<ToolResult> {
  const res = await client.reviews.quality(config.organizationId, input)
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(JSON.stringify(res.data), res.data)
}

export async function handleReviewUnreviewed(
  client: ProjectsOperatorClient,
  config: Config,
  input: z.infer<typeof reviewUnreviewedInputSchema>
): Promise<ToolResult> {
  const res = await client.reviews.unreviewed(config.organizationId, input)
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(JSON.stringify(res.data), res.data)
}

export async function handleReviewFindingsList(
  client: ProjectsOperatorClient,
  config: Config,
  input: z.infer<typeof reviewFindingsListInputSchema>
): Promise<ToolResult> {
  const res = await client.reviews.findings.list(config.organizationId, input)
  if (res.error !== null) return toolError(res.error)
  const findings = res.data.map((finding) => ({
    id: finding.id,
    reviewId: finding.reviewId,
    executionId: finding.executionId,
    briefId: finding.briefId,
    position: finding.position,
    label: `F${String(finding.position + 1).padStart(2, '0')}`,
    title: finding.title,
    severity: finding.severity,
    category: finding.category,
    cause: finding.cause,
    status: finding.status,
  }))
  return toolSuccess(JSON.stringify({ findings }), { findings })
}

export async function handleFindingUpdate(
  client: ProjectsOperatorClient,
  config: Config,
  input: z.infer<typeof findingUpdateInputSchema>
): Promise<ToolResult> {
  const denied = requireWriteCapability(config, 'delivery.review')
  if (denied) return denied
  const { finding, ...body } = input
  const res = await client.reviews.findings.update(
    config.organizationId,
    finding,
    body,
    actorOptions(config)
  )
  if (res.error !== null) return toolError(res.error)
  return toolSuccess(JSON.stringify({ finding: res.data }), {
    finding: res.data,
  })
}

export async function handleCorrectionCreate(
  client: ProjectsOperatorClient,
  config: Config,
  input: z.infer<typeof correctionCreateInputSchema>
): Promise<ToolResult> {
  const denied = requireWriteCapability(config, 'delivery.review')
  if (denied) return denied
  const res = await client.reviews.corrections.create(
    config.organizationId,
    {
      findingIds: input.findings,
      title: input.title,
      description: input.description,
    },
    actorOptions(config)
  )
  if (res.error !== null) return toolError(res.error)
  const payload = {
    taskId: res.data.task.id,
    task: res.data.task,
    remediations: res.data.remediations,
  }
  return toolSuccess(JSON.stringify(payload), payload)
}

export const executionReviewSubmitOutputSchema = z.object({
  reviewId: z.string(),
  findingIds: z.array(z.string()),
  verdict: z.enum(REVIEW_VERDICTS),
})

export const reviewFindingsListOutputSchema = z.object({
  findings: z.array(
    z.object({
      id: z.string(),
      reviewId: z.string(),
      executionId: z.string(),
      briefId: z.string().nullable(),
      position: z.number().int(),
      label: z.string(),
      title: z.string(),
      severity: z.enum(FINDING_SEVERITIES),
      category: z.enum(FINDING_CATEGORIES),
      cause: z.enum(FINDING_CAUSES),
      status: z.enum(FINDING_STATUSES),
    })
  ),
})

export const findingUpdateOutputSchema = z.object({
  finding: reviewFindingSchema,
})

export const correctionCreateOutputSchema = z.object({
  taskId: z.string(),
  task: z.record(z.string(), z.unknown()),
  remediations: z.array(findingRemediationSchema),
})

export function registerReviewTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
): void {
  server.registerTool(
    'execution.review',
    {
      description:
        "Record your review of a worker's Execution: one verdict and every finding in a single call. Set execution to the reviewed session id. Use it after you read the report, the diff and the checks. Retrying the same sourceRef returns the existing review. Recording a review never launches a worker. Requires projects:write.",
      inputSchema: executionReviewSubmitInputSchema,
      outputSchema: executionReviewSubmitOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleExecutionReviewSubmit(client, config, args)
    )
  )

  server.registerTool(
    'review.machine_scan',
    {
      description:
        "Check one Execution against recorded facts and add findings for what fails: failed verifications, and changed files outside the Brief's scope or inside its forbidden paths. No model is called. A failing check is a possible defect, not a confirmed one; confirm or dismiss it in your own review. Requires projects:write.",
      inputSchema: reviewMachineScanInputSchema,
      outputSchema: reviewMachineScanOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleReviewMachineScan(client, config, args)
    )
  )

  server.registerTool(
    'escaped_defect.create',
    {
      description:
        'Record a defect found after the work was accepted: link the bug Issue to the Execution that introduced it. It adds one finding marked escaped to that Execution. Say unknown when you cannot tell which Execution introduced it. Requires projects:write.',
      inputSchema: escapedDefectRecordInputSchema,
      outputSchema: executionReviewSubmitOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleEscapedDefectRecord(client, config, args)
    )
  )

  server.registerTool(
    'review_finding.list',
    {
      description:
        'List review findings with execution, brief, run, status, severity, category and model filters. Returns titles, severities, causes and statuses without descriptions.',
      inputSchema: reviewFindingsListInputSchema,
      outputSchema: reviewFindingsListOutputSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleReviewFindingsList(client, config, args)
    )
  )

  server.registerTool(
    'review_quality.get',
    {
      description:
        'Per model, effort and harness: reviewed work, first-pass acceptance, findings, rework, repair success and measured usage, with sample sizes. Unreviewed work is shown as unknown. Costs are estimates from the usage ledger, not bills.',
      inputSchema: reviewQualityInputSchema,
      outputSchema: modelQualitySchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleReviewQuality(client, config, args))
  )

  server.registerTool(
    'review_pattern.list',
    {
      description:
        'Recurring confirmed finding categories by model family, with supporting finding ids and counts.',
      inputSchema: reviewPatternsInputSchema,
      outputSchema: findingPatternsSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleReviewPatterns(client, config, args))
  )

  server.registerTool(
    'review_unreviewed.list',
    {
      description:
        'Finished Executions with a report and no review, so nothing is accepted by default.',
      inputSchema: reviewUnreviewedInputSchema,
      outputSchema: unreviewedSchema,
      annotations: READ_ONLY_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleReviewUnreviewed(client, config, args)
    )
  )

  server.registerTool(
    'finding.update',
    {
      description:
        'Update one finding: mark it addressed with the Execution or Verification that corrected it, verified once you confirmed the fix, or dismissed with a reason. Verified needs a Verification record or your own note on what you ran. Requires projects:write.',
      inputSchema: findingUpdateInputSchema,
      outputSchema: findingUpdateOutputSchema,
      annotations: UPDATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) => handleFindingUpdate(client, config, args))
  )

  server.registerTool(
    'correction.create',
    {
      description:
        "Create a Correction for one or more open findings of an Execution: the work a corrective attempt must do. Describe it using the sections in the Correction standard. Creating a Correction never launches a worker. To have a worker take it, put the Correction id in that worker's prompt next to the Brief id. Requires projects:write.",
      inputSchema: correctionCreateInputSchema,
      outputSchema: correctionCreateOutputSchema,
      annotations: CREATE_ANNOTATIONS,
    },
    withToolErrorBoundary((args) =>
      handleCorrectionCreate(client, config, args)
    )
  )
}
