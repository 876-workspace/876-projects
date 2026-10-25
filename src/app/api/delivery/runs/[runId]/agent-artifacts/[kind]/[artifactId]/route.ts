import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'

import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { serviceFailure } from '@/app/api/_lib/reporting-api'

const paramsSchema = z.strictObject({
  runId: z.string().trim().min(1),
  kind: z.enum(['transcript', 'trace']),
  artifactId: z.string().trim().min(1),
})

const querySchema = z
  .strictObject({
    download: z.enum(['0', '1']).optional(),
    preview: z.enum(['0', '1']).optional(),
  })
  .refine((query) => !(query.download === '1' && query.preview === '1'))

const PREVIEW_MAX_BYTES = 128 * 1024

function limitStream(source: ReadableStream<Uint8Array>, maxBytes: number) {
  const reader = source.getReader()
  let sent = 0
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      while (sent < maxBytes) {
        const { done, value } = await reader.read()
        if (done) {
          controller.close()
          return
        }
        const remaining = maxBytes - sent
        const chunk =
          value.byteLength > remaining ? value.subarray(0, remaining) : value
        sent += chunk.byteLength
        if (chunk.byteLength > 0) controller.enqueue(chunk)
        if (value.byteLength > remaining || sent >= maxBytes) {
          await reader.cancel()
          controller.close()
          return
        }
        if (chunk.byteLength > 0) return
      }
      controller.close()
    },
    cancel(reason) {
      return reader.cancel(reason)
    },
  })
}

export async function GET(
  request: Request,
  context: {
    params: Promise<{ runId: string; kind: string; artifactId: string }>
  }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.transcripts',
  })
  if (auth.response) return auth.response

  const parsedParams = paramsSchema.safeParse(await context.params)
  const query = Object.fromEntries(new URL(request.url).searchParams)
  const parsedQuery = querySchema.safeParse(query)
  if (!parsedParams.success || !parsedQuery.success)
    return apiJson(
      { error: 'Enter a valid archived artifact.' },
      { status: 422 }
    )

  if (parsedQuery.data.download === '1') {
    const downloadAuth = await requireApiAccess({
      module: 'delivery',
      permission: 'delivery.download-archives',
    })
    if (downloadAuth.response) return downloadAuth.response
  }

  const { runId, kind, artifactId } = parsedParams.data
  const readUrl = await projects.delivery.agentArtifacts.createHumanReadUrl(
    auth.orgId,
    {
      runId,
      kind,
      artifactId,
      actorUserId: auth.userId,
      action: parsedQuery.data.download === '1' ? 'download' : 'view',
    }
  )
  if (readUrl.error)
    return serviceFailure(
      readUrl.error,
      'Archived artifact could not be loaded.'
    )

  let upstream: Response
  try {
    upstream = await fetch(readUrl.data.url, {
      cache: 'no-store',
      redirect: 'error',
    })
  } catch {
    return apiJson(
      { error: 'Archived artifact could not be loaded.' },
      { status: 502 }
    )
  }
  if (!upstream.ok || !upstream.body)
    return apiJson(
      { error: 'Archived artifact could not be loaded.' },
      { status: 502 }
    )

  const safeId =
    artifactId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80) || 'artifact'
  const extension = kind === 'trace' ? 'ndjson' : 'jsonl'
  const preview = parsedQuery.data.preview === '1'
  return new Response(
    preview ? limitStream(upstream.body, PREVIEW_MAX_BYTES) : upstream.body,
    {
      status: 200,
      headers: {
        'content-type':
          kind === 'trace'
            ? 'application/x-ndjson; charset=utf-8'
            : 'text/plain; charset=utf-8',
        'content-disposition': `${parsedQuery.data.download === '1' ? 'attachment' : 'inline'}; filename="876-${kind}-${safeId}.${extension}"`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
        ...(preview
          ? { 'x-archive-preview-limit': String(PREVIEW_MAX_BYTES) }
          : {}),
      },
    }
  )
}
