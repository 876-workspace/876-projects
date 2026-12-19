import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  docsCollectResultSchema,
  errorAnnotationInputSchema,
  errorAnnotationResultSchema,
} from '@876/projects/contracts'
import {
  requireWriteCapability,
  workerDocsWriteCapability,
} from './authorization.js'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { collectDocsSnapshot } from './docs-collectors.js'
import { DOCS_TOOL_TEXT } from './docs-tool-text.js'
import { observeLocalProjectSource } from './project-source-observation.js'

export function registerDocsCollectorTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'docs.annotate_error',
    {
      description:
        'Update one error explanation with explicit origin evidence and an optimistic version. Identical semantic retries succeed; a reference refresh failure reports the committed annotation separately. A worker that may only propose docs stores the explanation as a draft for someone who maintains Docs to publish.',
      inputSchema: z.strictObject({
        projectId: z
          .string()
          .min(1)
          .describe('Project owning the error catalog.'),
        code: z
          .string()
          .min(1)
          .max(300)
          .describe('Stable namespaced error code.'),
        input: errorAnnotationInputSchema.describe(
          'Annotation patch, observed version and explicit authored origin evidence.'
        ),
      }),
      outputSchema: errorAnnotationResultSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      // A propose-only worker's annotation is stored as a draft (D11).
      const denied =
        workerDocsWriteCapability(config) === 'documentation.propose'
          ? null
          : requireWriteCapability(config, 'documentation.manage', {
              projectId: args.projectId,
            })
      if (denied) return denied
      const result = await client.docs.annotateError(
        config.organizationId,
        args.projectId,
        args.code,
        args.input
      )
      return result.error
        ? toolError(result.error)
        : toolSuccess(
            result.data.status === 'drafted'
              ? 'Annotation saved as a draft; someone who maintains Docs publishes it.'
              : `Annotation ${result.data.status}; reference ${result.data.reference}.`,
            result.data
          )
    })
  )
  server.registerTool(
    'docs.collect_reference',
    {
      description:
        'Collect a bounded authoritative OpenAPI document or static 876 error registry locally, redact sensitive examples, and refresh the Project reference only when its fingerprint changes. No provider required.',
      inputSchema: z.strictObject({
        projectId: z
          .string()
          .min(1)
          .describe('Project owning the canonical reference.'),
        directory: z
          .string()
          .min(1)
          .optional()
          .describe(
            'Local source directory; defaults to the host working directory.'
          ),
        path: z
          .string()
          .min(1)
          .max(1024)
          .describe('Project-relative authoritative collector entry file.'),
        collector: z
          .enum([
            'openapi',
            '876-error-registry',
            'statistics',
            'typedoc',
            'schema',
            'mcp-tools',
          ])
          .describe(
            [
              DOCS_TOOL_TEXT.docsCollectReference.statistics,
              DOCS_TOOL_TEXT.docsCollectReference.typedoc,
              DOCS_TOOL_TEXT.docsCollectReference.schema,
              DOCS_TOOL_TEXT.docsCollectReference.mcpTools,
            ].join(' ')
          ),
        owner: z
          .string()
          .max(300)
          .optional()
          .describe('Owning application or service for this registry.'),
        entityId: z
          .string()
          .optional()
          .describe(
            'Existing semantic entity to receive the reference, when known.'
          ),
      }),
      outputSchema: docsCollectResultSchema,
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    withToolErrorBoundary(async (args) => {
      const denial = requireWriteCapability(config, 'documentation.manage', {
        projectId: args.projectId,
      })
      if (denial) return denial
      const directory = args.directory ?? process.env.INIT_CWD ?? process.cwd()
      const local = await observeLocalProjectSource(directory)
      const source = await client.software.observeSource(
        config.organizationId,
        args.projectId,
        local.observation
      )
      if (source.error) return toolError(source.error)
      const snapshot = await collectDocsSnapshot({
        key: args.collector,
        directory,
        path: args.path,
        sourceId: source.data.id,
        revision: local.observation.vcs?.revision ?? null,
        owner: args.owner,
      })
      const final = await observeLocalProjectSource(directory)
      if (
        final.observation.key !== local.observation.key ||
        final.observation.vcs?.revision !== local.observation.vcs?.revision
      )
        return toolError(
          'projects/invalid-request',
          'Workspace revision changed during collection; collect again.'
        )
      const acceptedLocalCommit =
        local.committed && final.committed
          ? (final.observation.vcs?.revision ?? undefined)
          : undefined
      snapshot.sourceEvidence = {
        ...local.observation,
        worktree: {
          clean: Boolean(local.committed && final.committed),
          scope: local.observation.rootPath,
        },
      }
      const result = await client.docs.collect(
        config.organizationId,
        args.projectId,
        { entityId: args.entityId, snapshot, acceptedLocalCommit }
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        'Reference checked against its authoritative local source.',
        result.data
      )
    })
  )
}
