import 'server-only'
import { apiJson } from '@876/projects/shared/core/api'
import { z } from 'zod'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'

export const runtime = 'nodejs'

const EXCERPT_LENGTH = 400

const querySchema = z.object({
  planKey: z.string().trim().max(100).default(''),
  number: z.coerce.number().int().min(1).max(2_147_483_647),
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

  const found = await projects.delivery.decisions.byProjectNumber(
    auth.orgId, projectId, number, planKey ? { legacyPlanKey: planKey } : undefined
  )
  if (!found.data) return notFound()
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
    bodyMarkdown: decision.bodyMarkdown.slice(0, EXCERPT_LENGTH),
    supersededBy,
    href: `/projects/${encodeURIComponent(projectId)}/decisions/${encodeURIComponent(decision.id)}`,
  })
}
