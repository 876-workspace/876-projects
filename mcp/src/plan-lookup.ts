import type { ProjectsOperatorClient } from '@876/projects/operator'

/** The Plan id for a slug within one project, paging the Plan list; null when none matches. */
export async function planIdForSlug(
  client: ProjectsOperatorClient,
  organizationId: string,
  projectId: string,
  slug: string
): Promise<
  | { ok: true; planId: string | null }
  | {
      ok: false
      error: NonNullable<
        Awaited<ReturnType<ProjectsOperatorClient['plans']['list']>>['error']
      >
    }
> {
  let startingAfter: string | undefined
  for (let page = 0; page < 50; page++) {
    const result = await client.plans.list(organizationId, projectId, {
      limit: 100,
      ...(startingAfter ? { starting_after: startingAfter } : {}),
    })
    if (result.error) return { ok: false, error: result.error }
    const match = result.data.data.find((plan) => plan.slug === slug)
    if (match) return { ok: true, planId: match.id }
    if (!result.data.has_more || !result.data.data.length) break
    startingAfter = result.data.data.at(-1)!.id
  }
  return { ok: true, planId: null }
}
