import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  docsAreaContextSchema,
  docsApplyPatchInputSchema,
  docsPublishInputSchema,
  projectSourceSchema,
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
        'Document this area: prepare bounded local evidence and existing semantic Docs, or complete evidence-supported patches and publish at the strongest available local boundary. No GitHub or Git required. Read implementation before supplying prose; preserve unaffected sections and cite provenance.',
      inputSchema: z.strictObject({
        projectId: z
          .string()
          .min(1)
          .describe('Project owning this software and its Docs.'),
        topic: z
          .string()
          .trim()
          .min(1)
          .max(300)
          .describe('Bounded semantic area to learn and document.'),
        directory: z
          .string()
          .min(1)
          .max(2000)
          .optional()
          .describe(
            'Local source directory; defaults to the host working directory.'
          ),
        scopeHints: z
          .array(z.string().min(1).max(1024))
          .max(20)
          .default([])
          .describe(
            'Optional project-relative paths already known to belong to the area.'
          ),
        stage: z
          .enum(['prepare', 'complete'])
          .default('prepare')
          .describe(
            'Prepare learning context or publish investigated patches.'
          ),
        orientation: z
          .boolean()
          .default(false)
          .describe(
            'Create the optional one-time bounded Start here orientation.'
          ),
        patches: z
          .array(docsApplyPatchInputSchema)
          .max(8)
          .default([])
          .describe(
            'Minimal evidence-supported Docs patches for the completion stage.'
          ),
      }),
      outputSchema: z.object({
        context: docsAreaContextSchema.optional(),
        source: projectSourceSchema,
        workflow: z.array(z.string()),
        published: z.array(z.string()),
        boundary: docsPublishInputSchema.optional(),
      }),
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
      const source = await client.software.observeSource(
        config.organizationId,
        args.projectId,
        local.observation
      )
      if (source.error) return toolError(source.error)
      const context = await client.docs.areaContext(
        config.organizationId,
        args.projectId,
        { topic: args.topic, scopeHints: args.scopeHints }
      )
      if (context.error) return toolError(context.error)
      if (args.orientation && args.stage === 'prepare') {
        const existing = await client.docs.areaContext(
          config.organizationId,
          args.projectId,
          { topic: 'Start here', scopeHints: [] }
        )
        if (existing.error) return toolError(existing.error)
        if (existing.data.pages.some((page) => page.page.key === 'start-here'))
          return toolSuccess(
            'Project orientation already exists. Deepen individual areas through bounded learning.',
            {
              context: existing.data,
              source: source.data,
              workflow: [],
              published: [],
            }
          )
      }
      if (args.stage === 'prepare')
        return toolSuccess(
          'Bounded learning context ready. Investigate only this area, then complete evidence-supported patches.',
          {
            context: context.data,
            source: source.data,
            published: [],
            workflow: [
              ...(args.orientation
                ? [
                    'Create one start-here overview from the returned manifests and bounded top-level layout only. Explain purpose, major areas, high-level architecture, terminology and where to learn more. Do not scan the full repository. Set section provenance scope=orientation and reviewState=unreviewed. Do not establish inferred entity navigation.',
                  ]
                : []),
              'Search existing concepts, aliases and Docs before creating anything; extend an existing page when possible.',
              'Inspect the bounded source scope and its relevant tests/settings/contracts. Do not recursively document the repository.',
              'Prefer semantic names; generic folder or file names are suggestions, not established navigation.',
              'Populate only supported sections. Cite sourceId, paths, revision and origin in section provenance; mark invented examples agent-created.',
              'Use docs_apply for drafts, or complete this action with minimal patches. Speculation does not change Docs; accepted decisions remain rationale until implemented.',
            ],
          }
        )
      if (!args.patches.length)
        return toolError(
          'projects/invalid-request',
          'Completion requires evidence-supported patches.'
        )
      const boundary = docsPublishInputSchema.parse({
        boundary: local.committed ? 'local-commit' : 'run-completion',
        revision: local.committed ? local.observation.vcs?.revision : null,
      })
      const published: string[] = []
      for (const patch of args.patches) {
        if (
          args.orientation &&
          (patch.createPage?.key !== 'start-here' ||
            patch.sections.some(
              (section) =>
                section.provenance?.scope !== 'orientation' ||
                section.provenance.reviewState !== 'unreviewed'
            ))
        )
          return toolError(
            'projects/invalid-request',
            'Orientation creates one start-here page with orientation/unreviewed provenance.'
          )
        if (
          patch.sections.some(
            (section) =>
              !section.provenance || !section.provenance.sources.length
          )
        )
          return toolError(
            'projects/invalid-request',
            'Learning patches require section evidence and provenance.'
          )
        const applied = await client.docs.apply(
          config.organizationId,
          args.projectId,
          patch
        )
        if (applied.error) return toolError(applied.error)
        if (applied.data.operation !== 'patch')
          throw new Error('Unexpected Docs operation.')
        const result = await client.docs.publish(
          config.organizationId,
          args.projectId,
          applied.data.revisionId,
          boundary
        )
        if (result.error) return toolError(result.error)
        published.push(applied.data.pageKey)
      }
      return toolSuccess(
        'Area documentation published with recorded evidence.',
        { source: source.data, workflow: [], published, boundary }
      )
    })
  )
}
