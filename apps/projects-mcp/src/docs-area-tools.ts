import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  docsAreaContextSchema,
  docsAreaSessionSchema,
  docsAreaBatchResultSchema,
  docsApplyPatchInputSchema,
} from '@876/projects/contracts'
import { requireWriteCapability } from './authorization'
import type { Config } from './config'
import { toolError, toolSuccess, withToolErrorBoundary } from './format'
import { observeLocalProjectSource } from './project-source-observation'

export function registerDocsAreaTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'docs_document_area',
    {
      description:
        'Document this area: prepare a bounded investigation session, then atomically publish up to eight evidence-supported patches. Completion requires the prepare session and a stable batchId; retries return the original batch result. No GitHub or Git required.',
      inputSchema: z.strictObject({
        projectId: z
          .string()
          .min(1)
          .describe('Project owning the documentation.'),
        topic: z
          .string()
          .trim()
          .min(1)
          .max(300)
          .describe('Bounded semantic area to investigate.'),
        directory: z
          .string()
          .min(1)
          .max(2000)
          .optional()
          .describe(
            'Local source directory, defaulting to the host working directory.'
          ),
        scopeHints: z
          .array(z.string().min(1).max(1024))
          .max(20)
          .default([])
          .describe('Known project-relative investigation paths.'),
        stage: z
          .enum(['prepare', 'complete'])
          .default('prepare')
          .describe('Prepare a learning session or atomically complete it.'),
        orientation: z
          .boolean()
          .default(false)
          .describe('Prepare a bounded, unreviewed Start here orientation.'),
        areaSessionId: z
          .string()
          .min(1)
          .optional()
          .describe('Server-issued learning session returned by prepare.'),
        batchId: z
          .string()
          .min(1)
          .max(200)
          .optional()
          .describe(
            'Stable completion idempotency key; retain it for retries.'
          ),
        patches: z
          .array(docsApplyPatchInputSchema)
          .max(8)
          .default([])
          .describe('Minimal evidence-supported patches to publish together.'),
      }),
      outputSchema: z.object({
        context: docsAreaContextSchema.optional(),
        session: docsAreaSessionSchema.optional(),
        batch: docsAreaBatchResultSchema.optional(),
        workflow: z.array(z.string()),
        published: z.array(z.string()),
      }),
      // Prepare creates a session; only completion has durable batch replay.
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const denial = requireWriteCapability(config, 'documentation.manage', {
        projectId: args.projectId,
      })
      if (denial) return denial
      const local = await observeLocalProjectSource(
        args.directory ?? process.env.INIT_CWD ?? process.cwd()
      )
      if (args.stage === 'complete') {
        if (!args.areaSessionId || !args.batchId || !args.patches.length)
          return toolError(
            'projects/invalid-request',
            'Completion requires areaSessionId, stable batchId and evidence-supported patches.'
          )
        const result = await client.docs.areaPublish(
          config.organizationId,
          args.projectId,
          {
            areaSessionId: args.areaSessionId,
            batchId: args.batchId,
            source: local.observation,
            patches: args.patches,
          }
        )
        if (result.error) return toolError(result.error)
        return toolSuccess(
          'Area batch published atomically with immutable examination evidence.',
          { batch: result.data, workflow: [], published: result.data.published }
        )
      }
      const source = await client.software.observeSource(
        config.organizationId,
        args.projectId,
        local.observation
      )
      if (source.error) return toolError(source.error)
      if (args.orientation) {
        const existing = await client.docs.areaContext(
          config.organizationId,
          args.projectId,
          { topic: 'Start here', scopeHints: [] }
        )
        if (existing.error) return toolError(existing.error)
        if (existing.data.pages.some((page) => page.page.key === 'start-here'))
          return toolSuccess('Project orientation already exists.', {
            context: existing.data,
            workflow: [],
            published: [],
          })
      }
      const result = await client.docs.areaPrepare(
        config.organizationId,
        args.projectId,
        {
          topic: args.topic,
          scopeHints: args.scopeHints,
          sourceId: source.data.id,
          source: local.observation,
          orientation: args.orientation,
        }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        'Bounded learning session ready. Complete using its areaSessionId and a stable batchId.',
        {
          ...result.data,
          published: [],
          workflow: [
            ...(args.orientation
              ? [
                  'Inspect only returned manifests and top-level layout. Create one start-here overview with scope=orientation and reviewState=unreviewed.',
                ]
              : []),
            'Search concepts, aliases and existing Docs first. Investigate only the named area and its necessary implementation, tests, settings and contracts.',
            'Use semantic concepts. Extend existing sections, preserve unaffected prose and cite the source paths/revision actually examined. Mark invented examples agent-created.',
            'Keep speculation out of behavioral Docs. Complete with minimal patches in one atomic batch; a changed workspace downgrades publication strength without rewriting investigation provenance.',
          ],
        }
      )
    })
  )
}
