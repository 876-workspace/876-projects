import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import {
  isInspectableImageContentType,
  isInspectableTextContentType,
} from '@876/projects/contracts'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import type { Config } from './config.js'
import {
  formatAttachmentContinuation,
  type ContinuationCallArg,
} from './continuation.js'
import {
  formatRecordAttachmentList,
  toolError,
  toolSuccess,
  withToolErrorBoundary,
  type ToolResult,
} from './format.js'
import {
  recordAttachmentGetOutputSchema,
  recordAttachmentGetSchema,
  recordAttachmentsListOutputSchema,
  recordAttachmentsListSchema,
} from './schemas.js'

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
    ...(parsed.data.limit !== undefined ? { limit: parsed.data.limit } : {}),
    ...(parsed.data.cursor !== undefined ? { cursor: parsed.data.cursor } : {}),
  })
  if (result.error !== null) return toolError(result.error)

  // The continuation repeats the resource binding: the cursor is
  // rejected for any other request.
  const binding: ContinuationCallArg[] = [
    { name: 'resourceType', value: parsed.data.resourceType },
    { name: 'resourceId', value: parsed.data.resourceId },
    ...(parsed.data.includeComments !== undefined
      ? [{ name: 'includeComments', value: parsed.data.includeComments }]
      : []),
    ...(parsed.data.limit !== undefined
      ? [{ name: 'limit', value: parsed.data.limit }]
      : []),
  ]
  const continuationText = formatAttachmentContinuation(result.data, binding)
  const text = [
    formatRecordAttachmentList({
      attachments: result.data.attachments,
      commentAttachments: result.data.commentAttachments,
      unavailableCount: result.data.unavailableCount,
    }),
    ...(continuationText !== null ? ['', continuationText] : []),
  ].join('\n')

  return toolSuccess(text, result.data)
}

/**
 * API rejection codes that are expected inspection verdicts (the file
 * was classified, not fetched) rather than tool failures. Anything
 * else — a wrong file id, a transport fault — stays a tool error.
 */
const INSPECTION_REJECTIONS: Record<
  string,
  'unsupported-type' | 'too-large' | 'not-ready' | 'unavailable'
> = {
  'projects/record-attachment-unsupported-type': 'unsupported-type',
  'projects/record-attachment-too-large': 'too-large',
  'projects/record-attachment-not-ready': 'not-ready',
  'projects/record-attachment-unavailable': 'unavailable',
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
      ...(parsed.data.offset !== undefined
        ? { offset: parsed.data.offset }
        : {}),
    }
  )
  if (result.error !== null) {
    const status = INSPECTION_REJECTIONS[result.error.code]
    if (status === undefined) return toolError(result.error)
    return toolSuccess(
      `${parsed.data.fileId} was not inspected (${status}): ${result.error.message}`,
      {
        fileId: parsed.data.fileId,
        status,
        reason: result.error.message,
      }
    )
  }

  const { bytes, contentType } = result.data
  const byteSize = bytes.byteLength

  if (isInspectableImageContentType(contentType))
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
      structuredContent: {
        fileId: parsed.data.fileId,
        status: 'inspected' as const,
        kind: 'image' as const,
        contentType,
        byteSize,
        totalBytes: result.data.totalBytes,
      },
    }

  if (isInspectableTextContentType(contentType)) {
    const { startOffset, totalBytes, nextOffset } = result.data
    const windowText = new TextDecoder().decode(bytes)
    const endOffset = startOffset + byteSize
    if (nextOffset === null && startOffset === 0 && byteSize === totalBytes)
      return toolSuccess(
        `${parsed.data.fileId} — ${contentType}, ${byteSize} bytes:\n\n${windowText}`,
        {
          fileId: parsed.data.fileId,
          status: 'inspected' as const,
          kind: 'text' as const,
          contentType,
          byteSize,
          totalBytes,
        }
      )
    if (nextOffset === null && byteSize === 0)
      return toolSuccess(
        `${parsed.data.fileId} — ${contentType}, ${totalBytes} bytes: window at offset ${startOffset} is empty (end of file).`,
        {
          fileId: parsed.data.fileId,
          status: 'inspected' as const,
          kind: 'text' as const,
          contentType,
          byteSize,
          totalBytes,
        }
      )
    const head = `${parsed.data.fileId} — ${contentType}, bytes ${startOffset}-${endOffset - 1} of ${totalBytes}:`
    if (nextOffset === null)
      return toolSuccess(`${head}\n\n${windowText}`, {
        fileId: parsed.data.fileId,
        status: 'inspected' as const,
        kind: 'text' as const,
        contentType,
        byteSize,
        totalBytes,
      })
    const lines = [
      `  resourceType: ${JSON.stringify(parsed.data.resourceType)},`,
      `  resourceId: ${JSON.stringify(parsed.data.resourceId)},`,
      `  fileId: ${JSON.stringify(parsed.data.fileId)},`,
      `  offset: ${nextOffset}`,
    ]
    return toolSuccess(
      `${head}\n\n${windowText}\n\nMore text remains.\n\nContinue:\nprojects_read resource record_attachment action get {\n${lines.join('\n')}\n}`,
      {
        fileId: parsed.data.fileId,
        status: 'inspected-partial' as const,
        kind: 'text' as const,
        contentType,
        byteSize,
        totalBytes,
        nextOffset,
      }
    )
  }

  // Defense: the API returned bytes for a type this build cannot
  // render. Report the gap instead of dumping opaque bytes as text.
  const reason = `Inline rendering does not support ${contentType}.`
  return toolSuccess(
    `${parsed.data.fileId} — ${contentType}, ${byteSize} bytes. ${reason} Fetch this file from the Projects app to inspect it.`,
    {
      fileId: parsed.data.fileId,
      status: 'unsupported-type' as const,
      contentType,
      byteSize,
      totalBytes: result.data.totalBytes,
      reason,
    }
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
    'record_attachment.list',
    {
      description:
        'List file attachments hanging off a record (issue, comment, goal, task list, or project) with authorized metadata. For issues, includeComments also lists comment attachments. When attachments remain, the response names the exact call and cursor to continue. Metadata is never inspected content; fetch bytes with projects_read resource record_attachment action get.',
      inputSchema: recordAttachmentsListSchema,
      outputSchema: recordAttachmentsListOutputSchema,
      annotations: readOnly,
    },
    withToolErrorBoundary((args) =>
      handleRecordAttachmentsList(client, config, args)
    )
  )
  server.registerTool(
    'record_attachment.get',
    {
      description:
        'Fetch one attachment’s bytes on demand with a typed inspection outcome. Images return inline image content and text returns in bounded resumable windows; anything else reports why it was not inspected. Only inspected means the complete file was reviewed.',
      inputSchema: recordAttachmentGetSchema,
      outputSchema: recordAttachmentGetOutputSchema,
      annotations: readOnly,
    },
    withToolErrorBoundary((args) =>
      handleRecordAttachmentGet(client, config, args)
    )
  )
}
