import { z } from 'zod'
import type { Result } from '@876/projects'
import {
  aiChangeOrderImpactDraftSchema,
  aiTriageAssessmentSchema,
  documentAudienceSchema,
  documentEntrySchema,
  documentStatusSchema,
  documentSubjectTypeSchema,
} from '@876/projects/customers'
import type { McpToolPack } from './extensions/types.js'

export const customersGetTriageContextSchema = z
  .object({
    requestId: z
      .string()
      .trim()
      .min(1)
      .describe('ClientRequest ID to fetch triage prompt and context for.'),
  })
  .strict()

export const customersDraftRequestTriageSchema = z
  .object({
    requestId: z
      .string()
      .trim()
      .min(1)
      .describe('ClientRequest ID to triage without setting disposition.'),
    assessment: aiTriageAssessmentSchema
      .optional()
      .describe(
        'Optional pre-computed structured triage assessment stored only in aiAssessment; omit to invoke the backend AI runner.'
      ),
  })
  .strict()

export const customersGetEstimateContextSchema = z
  .object({
    changeOrderId: z
      .string()
      .trim()
      .min(1)
      .describe('ChangeOrder ID to fetch estimator prompt and context for.'),
  })
  .strict()

export const customersDraftChangeOrderImpactSchema = z
  .object({
    changeOrderId: z
      .string()
      .trim()
      .min(1)
      .describe('ChangeOrder ID to draft non-monetary impact for.'),
    draft: aiChangeOrderImpactDraftSchema
      .optional()
      .describe(
        'Optional pre-computed non-monetary impact draft stored only in ChangeOrder.impact; omit to invoke the backend AI runner.'
      ),
  })
  .strict()

export const customersCheckIssueDelegationToolSchema = z
  .object({
    issueId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Single Issue ID to check for agent delegation authorization.'),
    issueIds: z
      .array(z.string().trim().min(1))
      .min(1)
      .max(200)
      .optional()
      .describe(
        'Batch of Issue IDs to check for agent delegation authorization.'
      ),
    enforce: z
      .boolean()
      .optional()
      .describe(
        'When checking issueIds, ask the API to reject blocked batches with 422.'
      ),
  })
  .strict()

const customersCheckIssueDelegationValidationSchema =
  customersCheckIssueDelegationToolSchema.refine(
    (input) =>
      (input.issueId !== undefined ? 1 : 0) +
        (input.issueIds !== undefined ? 1 : 0) ===
      1,
    {
      message: 'Provide either issueId or issueIds, not both or neither.',
    }
  )

function mcpValidationError(error: z.ZodError) {
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: error.issues
          .map(
            (issue: { path: PropertyKey[]; message: string }) =>
              `${issue.path.join('.')}: ${issue.message}`
          )
          .join(', '),
      },
    ],
  }
}

function mcpSdkError(error: { code: string; message: string }) {
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: `${error.code}: ${error.message}`,
      },
    ],
  }
}

export const customersChangeControlToolPack: McpToolPack = {
  id: 'customers-change-control',
  register(server, { client, config, withToolErrorBoundary }) {
    server.registerTool(
      'client_request.get_triage_context',
      {
        description:
          'Read the context and guidance prompt for triaging a client request.',
        inputSchema: customersGetTriageContextSchema,
        outputSchema: z.object({ triageContext: z.unknown() }),
        annotations: { readOnlyHint: true },
      },
      withToolErrorBoundary(async (args: unknown) => {
        const parsed = customersGetTriageContextSchema.safeParse(args)
        if (!parsed.success) {
          return mcpValidationError(parsed.error)
        }
        const requestsClient = client.clientRequests
        const res = await requestsClient.getTriageContext(
          config.organizationId,
          parsed.data.requestId
        )
        if (res.error) {
          return mcpSdkError(res.error)
        }
        return {
          content: [
            {
              type: 'text' as const,
              text: [
                `Request ${res.data.requestId} (engagement ${res.data.engagementId ?? 'unlinked'})`,
                `Prompt checksum: ${res.data.promptChecksum}`,
                `CRM thread: ${res.data.context.request.crmThreadStatus}`,
                res.data.prompt,
              ].join('\n'),
            },
          ],
          structuredContent: { triageContext: res.data },
        }
      })
    )

    server.registerTool(
      'client_request.draft_triage',
      {
        description:
          'Draft an assessment of a client request (warranty, change order or support) for a person to review.',
        inputSchema: customersDraftRequestTriageSchema,
        outputSchema: z.object({ triage: z.unknown() }),
        annotations: { readOnlyHint: false },
      },
      withToolErrorBoundary(async (args: unknown) => {
        const parsed = customersDraftRequestTriageSchema.safeParse(args)
        if (!parsed.success) {
          return mcpValidationError(parsed.error)
        }
        const requestsClient = client.clientRequests
        const input =
          parsed.data.assessment !== undefined
            ? { assessment: parsed.data.assessment }
            : {}
        const res = await requestsClient.runTriage(
          config.organizationId,
          parsed.data.requestId,
          input
        )
        if (res.error) {
          return mcpSdkError(res.error)
        }
        return {
          content: [
            {
              type: 'text' as const,
              text: [
                `Drafted AI triage for ${res.data.request.id}:`,
                `classification=${res.data.assessment.classification}`,
                `recommendedDisposition=${res.data.assessment.recommendedDisposition}`,
                `storedDisposition=${res.data.request.disposition}`,
                `confidence=${res.data.assessment.confidence}`,
              ].join(' '),
            },
          ],
          structuredContent: { triage: res.data },
        }
      })
    )

    server.registerTool(
      'change_order.get_estimate_context',
      {
        description:
          'Read the context and guidance prompt for estimating a change order.',
        inputSchema: customersGetEstimateContextSchema,
        outputSchema: z.object({ estimateContext: z.unknown() }),
        annotations: { readOnlyHint: true },
      },
      withToolErrorBoundary(async (args: unknown) => {
        const parsed = customersGetEstimateContextSchema.safeParse(args)
        if (!parsed.success) {
          return mcpValidationError(parsed.error)
        }
        const changeOrdersClient = client.changeOrders
        const res = await changeOrdersClient.getEstimateContext(
          config.organizationId,
          parsed.data.changeOrderId
        )
        if (res.error) {
          return mcpSdkError(res.error)
        }
        return {
          content: [
            {
              type: 'text' as const,
              text: [
                `ChangeOrder ${res.data.changeOrderId} (engagement ${res.data.engagementId})`,
                `Prompt checksum: ${res.data.promptChecksum}`,
                res.data.prompt,
              ].join('\n'),
            },
          ],
          structuredContent: { estimateContext: res.data },
        }
      })
    )

    server.registerTool(
      'change_order.draft_impact',
      {
        description:
          'Draft a non-monetary change-order impact assessment for human review.',
        inputSchema: customersDraftChangeOrderImpactSchema,
        outputSchema: z.object({ estimate: z.unknown() }),
        annotations: { readOnlyHint: false },
      },
      withToolErrorBoundary(async (args: unknown) => {
        const parsed = customersDraftChangeOrderImpactSchema.safeParse(args)
        if (!parsed.success) {
          return mcpValidationError(parsed.error)
        }
        const changeOrdersClient = client.changeOrders
        const input =
          parsed.data.draft !== undefined ? { draft: parsed.data.draft } : {}
        const res = await changeOrdersClient.runEstimate(
          config.organizationId,
          parsed.data.changeOrderId,
          input
        )
        if (res.error) {
          return mcpSdkError(res.error)
        }
        return {
          content: [
            {
              type: 'text' as const,
              text: `Drafted non-monetary impact for ChangeOrder ${res.data.changeOrder.key} (${res.data.draft.scopeChanges.length} scope changes, status=${res.data.changeOrder.status}).`,
            },
          ],
          structuredContent: { estimate: res.data },
        }
      })
    )

    server.registerTool(
      'issue.check_client_delegation',
      {
        description:
          'Check whether an Issue (issueId) or batch of Issues (issueIds) is authorized for agent delegation under ChangeOrder approval gating (D07).',
        inputSchema: customersCheckIssueDelegationToolSchema,
        outputSchema: z.object({ authorization: z.unknown() }),
        annotations: { readOnlyHint: true },
      },
      withToolErrorBoundary(async (args: unknown) => {
        const parsed = customersCheckIssueDelegationValidationSchema.safeParse(
          args ?? {}
        )
        if (!parsed.success) {
          return mcpValidationError(parsed.error)
        }
        const changeOrdersClient = client.changeOrders
        const res =
          parsed.data.issueId !== undefined
            ? await changeOrdersClient.checkIssueDelegation(
                config.organizationId,
                parsed.data.issueId
              )
            : await changeOrdersClient.checkIssuesDelegation(
                config.organizationId,
                {
                  issueIds: parsed.data.issueIds!,
                  ...(parsed.data.enforce !== undefined
                    ? { enforce: parsed.data.enforce }
                    : {}),
                }
              )
        if (res.error) {
          return mcpSdkError(res.error)
        }
        const blockers = res.data.blockedBy
          .map(
            (blocker: { issueId: string; key: string; status: string }) =>
              `${blocker.issueId} (${blocker.key}: ${blocker.status})`
          )
          .join(', ')
        return {
          content: [
            {
              type: 'text' as const,
              text: res.data.authorized
                ? `Delegation authorized for ${res.data.checkedIssueIds.join(', ')}.`
                : `Delegation blocked for ${res.data.checkedIssueIds.join(', ')}: ${blockers}`,
            },
          ],
          structuredContent: { authorization: res.data },
        }
      })
    )
  },
}

const subjectFields = {
  subjectType: documentSubjectTypeSchema.describe(
    'Kind of Customers record the document is filed against.'
  ),
  subjectId: z
    .string()
    .trim()
    .min(1)
    .describe('ID of the Customers record the document is filed against.'),
}

const documentFields = {
  ...subjectFields,
  docType: z
    .string()
    .trim()
    .min(1)
    .describe('Document type, such as agreement, specification or handover.'),
  title: z.string().trim().min(1).describe('Title shown in the register.'),
  storageFileId: z
    .string()
    .nullable()
    .optional()
    .describe('Storage file ID when the document is an uploaded file.'),
  projectsDocId: z
    .string()
    .nullable()
    .optional()
    .describe('Projects Docs page ID when the document is a Docs page.'),
  vaultPointer: z
    .string()
    .nullable()
    .optional()
    .describe('Pointer to a document held in an external vault.'),
  status: documentStatusSchema
    .optional()
    .describe('Lifecycle status of the document.'),
  audience: documentAudienceSchema
    .optional()
    .describe('Who may see the document, including client contacts.'),
  required: z
    .boolean()
    .optional()
    .describe('Whether the document is required before handover.'),
}

export const documentRegisterToolPack: McpToolPack = {
  id: 'customers-document-register',
  register(server, { client, config, withToolErrorBoundary }) {
    const list = z
      .object({
        ...subjectFields,
        limit: z
          .number()
          .int()
          .min(1)
          .max(200)
          .optional()
          .describe('Maximum entries to return (1-200).'),
        offset: z
          .number()
          .int()
          .nonnegative()
          .optional()
          .describe('Entries to skip before the first returned.'),
      })
      .strict()
    const create = z.object(documentFields).strict()
    const identify = z
      .object({
        id: z.string().trim().min(1).describe('Document register entry ID.'),
      })
      .strict()
    const update = identify
      .extend({
        input: create.partial().describe('Fields to change on the entry.'),
      })
      .strict()
    function register<Input extends z.ZodObject, Data>(
      action: string,
      description: string,
      inputSchema: Input,
      output: z.ZodType,
      annotations: { readOnlyHint: boolean; destructiveHint?: boolean },
      call: (args: z.output<Input>) => Promise<Result<Data>>
    ) {
      server.registerTool(
        `document_register.${action}`,
        {
          description,
          // Widened so the SDK overloads do not infer from the generic.
          inputSchema: inputSchema as z.ZodObject,
          outputSchema: z.object({ result: output }),
          annotations,
        },
        withToolErrorBoundary(async (args: unknown) => {
          const parsed = inputSchema.safeParse(args)
          if (!parsed.success) return mcpValidationError(parsed.error)
          const response = await call(parsed.data)
          if (response.error) return mcpSdkError(response.error)
          return {
            content: [
              { type: 'text' as const, text: JSON.stringify(response.data) },
            ],
            structuredContent: { result: response.data },
          }
        })
      )
    }
    const { documentRegister } = client
    const org = config.organizationId
    register(
      'list',
      'List the document register entries filed against a customer, engagement or other Customers record.',
      list,
      z.unknown(),
      { readOnlyHint: true },
      (args) => documentRegister.list(org, args)
    )
    register(
      'get',
      'Read one document register entry with its subject, source and visibility.',
      identify,
      documentEntrySchema,
      { readOnlyHint: true },
      ({ id }) => documentRegister.retrieve(org, id)
    )
    register(
      'create',
      'File a new document register entry against a Customers record.',
      create,
      documentEntrySchema,
      { readOnlyHint: false },
      (args) => documentRegister.create(org, args)
    )
    register(
      'update',
      'Change the title, source or visibility of a document register entry.',
      update,
      documentEntrySchema,
      { readOnlyHint: false },
      ({ id, input }) => documentRegister.update(org, id, input)
    )
    register(
      'delete',
      'Remove a document register entry from its Customers record.',
      identify,
      z.object({ id: z.string(), deleted: z.literal(true) }),
      { readOnlyHint: false, destructiveHint: true },
      ({ id }) => documentRegister.delete(org, id)
    )
  },
}
