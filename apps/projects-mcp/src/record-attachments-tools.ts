import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import type { Config } from './config'
import {
  formatRecordAttachmentList,
  toolError,
  toolSuccess,
  withToolErrorBoundary,
  type ToolResult,
} from './format'
import {
  recordAttachmentGetOutputSchema,
  recordAttachmentGetSchema,
  recordAttachmentsListOutputSchema,
  recordAttachmentsListSchema,
} from './schemas'

function invalidArguments(error: z.ZodError): ToolResult {
  return toolError({
    code: 'validation/invalid-arguments',
    message: error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join(', '),
  })
}

export async function handleRecordAttachmentsList(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = recordAttachmentsListSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)

  const result = await client.recordAttachments.list(config.organizationId, {
    resourceType: parsed.data.resourceType,
    resourceId: parsed.data.resourceId,
    ...(parsed.data.includeComments !== undefined
      ? { includeComments: parsed.data.includeComments }
      : {}),
  })
  if (result.error !== null) return toolError(result.error)

  return toolSuccess(
    formatRecordAttachmentList({
      attachments: result.data.attachments,
      commentAttachments: result.data.commentAttachments,
      truncated: result.data.truncated,
      unavailableCount: result.data.unavailableCount,
    }),
    result.data
  )
}

export async function handleRecordAttachmentGet(
  client: ProjectsOperatorClient,
  config: Config,
  args: unknown
): Promise<ToolResult> {
  const parsed = recordAttachmentGetSchema.safeParse(args)
  if (!parsed.success) return invalidArguments(parsed.error)

  const result = await client.recordAttachments.readContent(
    config.organizationId,
    parsed.data.fileId,
    {
      resourceType: parsed.data.resourceType,
      resourceId: parsed.data.resourceId,
    }
  )
  if (result.error !== null) return toolError(result.error)

  const { bytes, contentType } = result.data
  const byteSize = bytes.byteLength
  const structured = {
    fileId: parsed.data.fileId,
    contentType,
    byteSize,
  }

  if (contentType.startsWith('image/'))
    return {
      content: [
        {
          type: 'text',
          text: `${parsed.data.fileId} — ${contentType}, ${byteSize} bytes, shown below.`,
        },
        {
          type: 'image',
          data: Buffer.from(bytes).toString('base64'),
          mimeType: contentType,
        },
      ],
      structuredContent: { ...structured, inline: 'image' as const },
    }

  if (contentType.startsWith('text/'))
    return toolSuccess(
      `${parsed.data.fileId} — ${contentType}, ${byteSize} bytes:\n\n${new TextDecoder().decode(bytes)}`,
      { ...structured, inline: 'text' as const }
    )

  return toolSuccess(
    `${parsed.data.fileId} — ${contentType}, ${byteSize} bytes. Only images and text render inline; fetch this file from the Projects app to inspect it.`,
    { ...structured, inline: 'metadata-only' as const }
  )
}

export function registerRecordAttachmentTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  const readOnly = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  } as const
  server.registerTool(
    'record_attachments_list',
    {
      description:
        'List file attachments hanging off a record (issue, comment, milestone, task list, or project) with authorized metadata. For issues, includeComments also lists comment attachments. Metadata is never inspected content; fetch bytes with record_attachment_get.',
      inputSchema: recordAttachmentsListSchema,
      outputSchema: recordAttachmentsListOutputSchema,
      annotations: readOnly,
    },
    withToolErrorBoundary((args) =>
      handleRecordAttachmentsList(client, config, args)
    )
  )
  server.registerTool(
    'record_attachment_get',
    {
      description:
        'Fetch one attachment’s bytes on demand. Images return inline image content and text returns inline; other types return metadata with a truthful capability note.',
      inputSchema: recordAttachmentGetSchema,
      outputSchema: recordAttachmentGetOutputSchema,
      annotations: readOnly,
    },
    withToolErrorBoundary((args) =>
      handleRecordAttachmentGet(client, config, args)
    )
  )
}
