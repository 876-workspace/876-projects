import 'server-only'
import { apiJson } from '@876/core/api'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import type { LiveRunTasks } from '@/types/live-run-tasks'

export const runtime = 'nodejs'

export async function GET(
  request: Request,
  { params }: { params: Promise<{ runId: string }> }
) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'delivery.view',
  })
  if (auth.response) return auth.response
  const { runId } = await params
  const [result, native] = await Promise.all([
    projects.delivery.tasks.list(auth.orgId, runId, { signal: request.signal }),
    projects.delivery.tasks.listNativeChecklists(auth.orgId, runId, {
      signal: request.signal,
    }),
  ])
  const headers = { 'Cache-Control': 'private, no-store' }
  if (result.error)
    return apiJson(result, {
      status: projectsErrorStatus(result.error.code),
      headers,
    })
  const latest = native.data?.reduce<
    NonNullable<typeof native.data>[number] | null
  >(
    (previous, snapshot) =>
      !previous || snapshot.createdAt > previous.createdAt
        ? snapshot
        : previous,
    null
  )
  const data: LiveRunTasks = {
    ...result.data,
    checklist: {
      source: native.error ? 'unknown' : latest ? 'native' : 'agent',
      syncStatus: latest?.syncStatus ?? 'unavailable',
      lastUpdatedAt:
        latest?.createdAt ??
        (result.data.data.length > 0
          ? Math.max(...result.data.data.map((task) => task.updatedAt))
          : null),
    },
  }
  return apiJson({ data, error: null }, { status: 200, headers })
}
