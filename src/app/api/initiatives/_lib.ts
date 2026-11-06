import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { z } from 'zod'

import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'

/** Initiative errors the shared status table does not know yet. */
const INITIATIVE_STATUS: Readonly<Record<string, number>> = {
  'projects/initiative-revision-conflict': 409,
  'projects/initiative-parent-cycle': 422,
  'projects/initiative-depth-exceeded': 422,
  'projects/initiative-project-already-attached': 409,
  'projects/initiative-project-not-attached': 404,
}

type Result = {
  data: unknown
  error: { code: string; message: string } | null
}

type Handler<Body> = (
  context: { orgId: string; userId: string },
  body: Body
) => Promise<Result>

/**
 * One adapter for every Initiative mutation: module and permission gate, body
 * validation, then the SDK call. The service result passes through so the
 * browser keeps the error `code` (a stale revision must stay a 409).
 */
export function initiativeRoute<Schema extends z.ZodType>(
  permission: 'projects.view' | 'projects.edit',
  schema: Schema | null,
  run: Handler<z.infer<Schema>>
) {
  return async (request: Request) => {
    const auth = await requireApiAccess({ module: 'projects', permission })
    if (auth.response) return auth.response

    let body: z.infer<Schema> = undefined as z.infer<Schema>
    if (schema) {
      const parsed = schema.safeParse(await request.json().catch(() => null))
      if (!parsed.success)
        return apiJson(
          {
            data: null,
            error: {
              code: 'projects/invalid-request',
              message: 'Check the highlighted fields and try again.',
            },
          },
          { status: 422 }
        )
      body = parsed.data
    }
    const result = await run({ orgId: auth.orgId, userId: auth.userId }, body)
    return apiJson(result, {
      status: result.error
        ? (INITIATIVE_STATUS[result.error.code] ??
          projectsErrorStatus(result.error.code))
        : 200,
      headers: { 'Cache-Control': 'private, no-store' },
    })
  }
}

export function segment(value: string): string {
  return decodeURIComponent(value)
}
