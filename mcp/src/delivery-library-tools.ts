import { z } from 'zod'
import type { Result } from '@876/projects'
import {
  OFFERING_STATUSES,
  PINNED_RESOURCE_KINDS,
} from '@876/projects/delivery-library'
import type { McpToolPack } from './extensions/types.js'

const gitCommitShaPinSchema = z
  .string()
  .trim()
  .min(7)
  .max(64)
  .regex(/^[a-fA-F0-9]+$/, 'Expected hexadecimal git commit SHA')

export const deliveryLibraryGetCatalogSchema = z
  .object({
    offeringId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Optional offering ID to filter the catalog to one offering.'),
    status: z
      .enum(OFFERING_STATUSES)
      .optional()
      .describe('Optional offering status filter (active or retired).'),
  })
  .strict()

export const deliveryLibraryListResourcesSchema = z
  .object({
    kind: z
      .enum(PINNED_RESOURCE_KINDS)
      .optional()
      .describe('Optional resource kind filter (stack, starter, skill, component, quality).'),
    commitShaPin: gitCommitShaPinSchema
      .optional()
      .describe('Optional Git commit SHA to read Delivery Library resources at.'),
  })
  .strict()

export const deliveryLibraryGetProjectPinsSchema = z
  .object({
    projectId: z
      .string()
      .trim()
      .min(1)
      .describe('Project ID whose pinned Delivery Library resources should be read.'),
  })
  .strict()

export const deliveryLibraryListSelectionsSchema = z
  .object({
    engagementId: z
      .string()
      .trim()
      .min(1)
      .describe('Engagement ID whose catalog selections should be listed.'),
  })
  .strict()

export const deliveryLibraryPreviewSelectionSchema = z
  .object({
    selectionId: z
      .string()
      .trim()
      .min(1)
      .describe('Engagement selection ID to resolve live Billing prices for.'),
  })
  .strict()

export const deliveryLibraryGenerateDiscoverySchema = z
  .object({
    offeringId: z
      .string()
      .trim()
      .min(1)
      .describe('Offering ID to draft discovery questions against.'),
    inquiry: z
      .string()
      .trim()
      .min(1)
      .max(16_000)
      .describe('Client inquiry or brief describing what they want built.'),
    notes: z
      .array(z.string().trim().min(1).max(2_000))
      .max(50)
      .optional()
      .describe('Optional notes already collected about the client.'),
    answeredCapabilities: z
      .array(z.string().trim().min(1).max(200))
      .max(100)
      .optional()
      .describe('Optional capability IDs or names already answered.'),
  })
  .strict()

export const deliveryLibrarySyncSchema = z
  .object({
    channel: z
      .enum(['stable', 'canary'])
      .optional()
      .describe('Guidance channel to sync Delivery Library artifacts into.'),
    dryRun: z
      .boolean()
      .optional()
      .describe('When true, reports planned guidance changes without writing.'),
    commitShaPin: gitCommitShaPinSchema
      .optional()
      .describe('Optional Git commit SHA pin to sync from.'),
  })
  .strict()

export const deliveryLibraryGenerateSelectionSchema = z
  .object({
    selectionId: z
      .string()
      .trim()
      .min(1)
      .describe('Engagement selection ID to materialize into project work and scope records.'),
    projectId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Optional existing engagement-linked project ID to target.'),
    projectName: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .optional()
      .describe('Optional project name when creating a new project for the engagement.'),
    authorUserId: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe('Optional author user ID recorded on created resource pins.'),
  })
  .strict()

function mcpValidationError(error: z.ZodError) {
  return {
    content: [
      {
        type: 'text' as const,
        text: `Invalid arguments: ${error.issues
          .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
          .join('; ')}`,
      },
    ],
    isError: true,
  }
}

function mcpSdkError(error: NonNullable<Result<unknown>['error']>) {
  return {
    content: [
      {
        type: 'text' as const,
        text: `Error [${error.code}]: ${error.message}`,
      },
    ],
    isError: true,
  }
}

export const deliveryLibraryToolPack: McpToolPack = {
  id: 'delivery-library',
  register(server, { client, config, withToolErrorBoundary }) {
    server.registerTool(
      'delivery_library.get_catalog',
      {
        description:
          'Read Delivery Library offerings, capabilities, starter links, and live Billing-resolved prices.',
        inputSchema: deliveryLibraryGetCatalogSchema,
        outputSchema: z.object({ catalog: z.unknown() }),
        annotations: { readOnlyHint: true },
      },
      withToolErrorBoundary(async (args: unknown) => {
        const parsed = deliveryLibraryGetCatalogSchema.safeParse(args)
        if (!parsed.success) return mcpValidationError(parsed.error)
        const res = await client.deliveryLibrary.getCatalog(
          config.organizationId,
          parsed.data
        )
        if (res.error) return mcpSdkError(res.error)
        return {
          content: [
            {
              type: 'text' as const,
              text: `Delivery catalog: ${res.data.offerings.length} offering(s), ${res.data.sharedCapabilities.length} shared capability/capabilities.`,
            },
          ],
          structuredContent: { catalog: res.data },
        }
      })
    )

    server.registerTool(
      'delivery_library.list_resources',
      {
        description:
          'List Git-pinned Delivery Library code resources (stacks, starters, skills, components, quality baselines).',
        inputSchema: deliveryLibraryListResourcesSchema,
        outputSchema: z.object({ resources: z.array(z.unknown()) }),
        annotations: { readOnlyHint: true },
      },
      withToolErrorBoundary(async (args: unknown) => {
        const parsed = deliveryLibraryListResourcesSchema.safeParse(args)
        if (!parsed.success) return mcpValidationError(parsed.error)
        const res = await client.deliveryLibrary.listResources(
          config.organizationId,
          parsed.data
        )
        if (res.error) return mcpSdkError(res.error)
        return {
          content: [
            {
              type: 'text' as const,
              text:
                res.data.data.length === 0
                  ? 'No Delivery Library resources found.'
                  : res.data.data
                      .map(
                        (item) =>
                          `${item.kind}/${item.key} @ ${item.commitSha.slice(0, 10)} (${item.path})`
                      )
                      .join('\n'),
            },
          ],
          structuredContent: { resources: res.data.data },
        }
      })
    )

    server.registerTool(
      'delivery_library.get_project_pins',
      {
        description:
          'Read persisted Delivery Library starter and resource commit-SHA pins on a project.',
        inputSchema: deliveryLibraryGetProjectPinsSchema,
        outputSchema: z.object({ pins: z.unknown() }),
        annotations: { readOnlyHint: true },
      },
      withToolErrorBoundary(async (args: unknown) => {
        const parsed = deliveryLibraryGetProjectPinsSchema.safeParse(args)
        if (!parsed.success) return mcpValidationError(parsed.error)
        const res = await client.deliveryLibrary.getProjectPins(
          config.organizationId,
          parsed.data.projectId
        )
        if (res.error) return mcpSdkError(res.error)
        return {
          content: [
            {
              type: 'text' as const,
              text: `Project ${res.data.projectId}: ${res.data.pinnedResources.length} pinned Delivery Library resource(s).`,
            },
          ],
          structuredContent: { pins: res.data },
        }
      })
    )

    server.registerTool(
      'delivery_library.list_selections',
      {
        description:
          'List Delivery Library catalog selections recorded for an engagement.',
        inputSchema: deliveryLibraryListSelectionsSchema,
        outputSchema: z.object({ selections: z.array(z.unknown()) }),
        annotations: { readOnlyHint: true },
      },
      withToolErrorBoundary(async (args: unknown) => {
        const parsed = deliveryLibraryListSelectionsSchema.safeParse(args)
        if (!parsed.success) return mcpValidationError(parsed.error)
        const res = await client.deliveryLibrary.listSelections(
          config.organizationId,
          parsed.data.engagementId
        )
        if (res.error) return mcpSdkError(res.error)
        return {
          content: [
            {
              type: 'text' as const,
              text:
                res.data.data.length === 0
                  ? `No selections recorded for engagement ${parsed.data.engagementId}.`
                  : res.data.data
                      .map(
                        (sel) =>
                          `${sel.id} [${sel.status}] offering=${sel.offeringId} capabilities=${sel.capabilities.length}`
                      )
                      .join('\n'),
            },
          ],
          structuredContent: { selections: res.data.data },
        }
      })
    )

    server.registerTool(
      'delivery_library.preview_selection',
      {
        description:
          'Preview live Billing-resolved price lines and totals for an engagement selection.',
        inputSchema: deliveryLibraryPreviewSelectionSchema,
        outputSchema: z.object({ preview: z.unknown() }),
        annotations: { readOnlyHint: true },
      },
      withToolErrorBoundary(async (args: unknown) => {
        const parsed = deliveryLibraryPreviewSelectionSchema.safeParse(args)
        if (!parsed.success) return mcpValidationError(parsed.error)
        const res = await client.deliveryLibrary.previewSelection(
          config.organizationId,
          parsed.data.selectionId
        )
        if (res.error) return mcpSdkError(res.error)
        return {
          content: [
            {
              type: 'text' as const,
              text: `Selection ${res.data.selectionId}: ${res.data.lines.length} priced line(s), ${res.data.unpricedCapabilityIds.length} unpriced capability/capabilities.`,
            },
          ],
          structuredContent: { preview: res.data },
        }
      })
    )

    server.registerTool(
      'delivery_library.generate_discovery',
      {
        description:
          'Draft discovery questions, assumptions to confirm, and document requests for an offering and client inquiry.',
        inputSchema: deliveryLibraryGenerateDiscoverySchema,
        outputSchema: z.object({ discovery: z.unknown() }),
        annotations: { readOnlyHint: false },
      },
      withToolErrorBoundary(async (args: unknown) => {
        const parsed = deliveryLibraryGenerateDiscoverySchema.safeParse(args)
        if (!parsed.success) return mcpValidationError(parsed.error)
        const res = await client.deliveryLibrary.generateDiscovery(
          config.organizationId,
          parsed.data
        )
        if (res.error) return mcpSdkError(res.error)
        return {
          content: [
            {
              type: 'text' as const,
              text: `Discovery draft (${res.data.mode}) for offering ${res.data.offeringId}: ${res.data.questions.length} question(s), ${res.data.assumptionsToConfirm.length} assumption(s), ${res.data.documentsToRequest.length} document request(s).`,
            },
          ],
          structuredContent: { discovery: res.data },
        }
      })
    )

    server.registerTool(
      'delivery_library.sync',
      {
        description:
          'Sync Delivery Library skills, stacks, and quality baselines into organization guidance (supports dryRun).',
        inputSchema: deliveryLibrarySyncSchema,
        outputSchema: z.object({ sync: z.unknown() }),
        annotations: { readOnlyHint: false },
      },
      withToolErrorBoundary(async (args: unknown) => {
        const parsed = deliveryLibrarySyncSchema.safeParse(args)
        if (!parsed.success) return mcpValidationError(parsed.error)
        const res = await client.deliveryLibrary.syncLibrary(
          config.organizationId,
          parsed.data
        )
        if (res.error) return mcpSdkError(res.error)
        return {
          content: [
            {
              type: 'text' as const,
              text: `Delivery Library sync (${res.data.channel}${res.data.dryRun ? ', dryRun' : ''}) @ ${res.data.headCommitSha.slice(0, 10)}: created=${res.data.counts.guidanceCreated}, updated=${res.data.counts.guidanceUpdated}, unchanged=${res.data.counts.guidanceUnchanged}.`,
            },
          ],
          structuredContent: { sync: res.data },
        }
      })
    )

    server.registerTool(
      'delivery_library.generate_selection',
      {
        description:
          'Materialize an engagement selection into project goals, requirement issues, acceptance criteria, pinned starters, and draft quote/baseline or change order.',
        inputSchema: deliveryLibraryGenerateSelectionSchema,
        outputSchema: z.object({ generation: z.unknown() }),
        annotations: { readOnlyHint: false },
      },
      withToolErrorBoundary(async (args: unknown) => {
        const parsed = deliveryLibraryGenerateSelectionSchema.safeParse(args)
        if (!parsed.success) return mcpValidationError(parsed.error)
        const { selectionId, ...input } = parsed.data
        const res = await client.deliveryLibrary.generateSelection(
          config.organizationId,
          selectionId,
          input
        )
        if (res.error) return mcpSdkError(res.error)
        return {
          content: [
            {
              type: 'text' as const,
              text: `Selection ${res.data.selection.id} (${res.data.mode}${res.data.alreadyGenerated ? ', already generated' : ''}): goals=${res.data.counts.goals}, issues=${res.data.counts.issues}, acceptanceCriteria=${res.data.counts.acceptanceCriteria}, resourcePins=${res.data.counts.resourcePins}.`,
            },
          ],
          structuredContent: { generation: res.data },
        }
      })
    )
  },
}
