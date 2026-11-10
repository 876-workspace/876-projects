import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

const EXCERPT_LENGTH = 400
const ALL_STATUSES = ['proposed', 'accepted', 'rejected', 'superseded']

const querySchema = z.object({
  planKey: z.string().trim().max(100).default(''),
  number: z.coerce.number().int().min(1).max(9999),
  projectId: z.string().trim().min(1),
})

const notFound = () =>
  apiJson({ error: 'Decision not available.' }, { status: 404 })

/** Resolves a decision mention to the fields its hover card shows. */
export async function GET(request: Request) {
  const auth = await requireApiAccess({
    module: 'delivery',
    permission: 'projects.view',
  })
  if (auth.response) return auth.response
  const { searchParams } = new URL(request.url)
  const parsed = querySchema.safeParse({
    planKey: searchParams.get('planKey') ?? '',
    number: searchParams.get('number'),
    projectId: searchParams.get('projectId'),
  })
  if (!parsed.success) return notFound()
  const { planKey, number, projectId } = parsed.data

  const listed = await projects.delivery.decisions.listForProject(
    auth.orgId,
    projectId,
    { status: ALL_STATUSES }
  )
  if (listed.error || !listed.data)
    return apiJson(
      { data: null, error: listed.error },
      { status: listed.error ? projectsErrorStatus(listed.error.code) : 502 }
    )
  const candidate = listed.data.data.find(
    (item) =>
      item.number === number &&
      item.planId &&
      (planKey === '' || item.planKey?.toLowerCase() === planKey.toLowerCase())
  )
  if (!candidate?.planId) return notFound()

  const found = await projects.delivery.decisions.byNumber(
    auth.orgId,
    candidate.planId,
    number
  )
  if (found.error || !found.data || found.data.projectId !== projectId)
    return notFound()
  const decision = found.data

  let supersededBy: { displayId: string | null } | null = null
  if (decision.supersededById) {
    const successor = await projects.delivery.decisions.retrieve(
      auth.orgId,
      decision.supersededById
    )
    supersededBy = { displayId: successor.data?.displayId ?? null }
  }

  return apiJson({
    id: decision.id,
    displayId: decision.displayId,
    planKey: decision.planKey,
    title: decision.title,
    status: decision.status,
    decisionMarkdown: decision.decisionMarkdown.slice(0, EXCERPT_LENGTH),
    supersededBy,
    href: `/projects/${encodeURIComponent(projectId)}/decisions/${encodeURIComponent(decision.id)}`,
  })
}
