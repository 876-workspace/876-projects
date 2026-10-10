import 'server-only'

import { apiJson } from '@876/core/api'
import { requireApiAccess } from '@/lib/auth/api-permission'
import { projects } from '@/lib/clients/projects'
import { projectsErrorStatus } from '@/app/api/_lib/error-status'

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string; issueRef: string }> }
) {
  const auth = await requireApiAccess({
    module: 'projects',
    permission: 'projects.edit',
  })
  if (auth.response) return auth.response
  const { projectId, issueRef } = await params
  const input = await request.json().catch(() => null)
  const runId = typeof input?.runId === 'string' ? input.runId : undefined
  if (!runId)
    return apiJson({ error: 'Choose a Run to save.' }, { status: 422 })

  const tour = await projects.software.changeTour(
    auth.orgId,
    projectId,
    issueRef,
    runId,
    { signal: request.signal }
  )
  if (tour.error)
    return apiJson(tour, { status: projectsErrorStatus(tour.error.code) })
  const snapshot = tour.data
  const slug = `change-tour-${snapshot.run.id.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  const existing = await projects.wiki.retrieve(auth.orgId, projectId, slug, {
    signal: request.signal,
  })
  if (existing.error && existing.error.code !== 'projects/wiki-page-not-found')
    return apiJson(existing, {
      status: projectsErrorStatus(existing.error.code),
    })
  let pageId = existing.error ? null : existing.data.id
  if (!pageId) {
    const body = [
      `Generated from Run ${snapshot.run.number}. This is a saved snapshot; it does not update automatically.`,
      `## What changed\n${snapshot.whatChanged}`,
      `## Why\n${snapshot.why}`,
      `## How it works now\n${snapshot.howItWorksNow}`,
      `## Key code areas\n${snapshot.codeAreas.map((path) => `- \`${path.replaceAll('`', '')}\``).join('\n') || 'No change set recorded.'}`,
      `## Decisions\n${snapshot.decisions.map((item) => `- **${item.title}**: ${item.explanation}`).join('\n') || 'None recorded.'}`,
      `## Plan deviations\n${snapshot.deviations.map((item) => `- **${item.title}**: ${item.explanation}`).join('\n') || 'None recorded.'}`,
      `## Verification\n${snapshot.verification.map((item) => `- ${item.status}: ${item.name}${item.summary ? ` — ${item.summary}` : ''}`).join('\n') || 'No checks recorded.'}`,
      `## Known follow-up\n${snapshot.followUp.map((item) => `- ${item}`).join('\n') || 'None recorded.'}`,
    ].join('\n\n')
    const created = await projects.wiki.create(
      auth.orgId,
      projectId,
      {
        title: `Change Tour: ${snapshot.issue.identifier} · Run ${snapshot.run.number}`,
        slug,
        body,
        kind: 'document',
        issueId: snapshot.issue.id,
        implementationRunId: snapshot.run.id,
        authorUserId: auth.userId,
      },
      { signal: request.signal }
    )
    if (created.error && created.error.code !== 'projects/wiki-page-slug-taken')
      return apiJson(created, {
        status: projectsErrorStatus(created.error.code),
      })
    if (created.error) {
      const raced = await projects.wiki.retrieve(auth.orgId, projectId, slug, {
        signal: request.signal,
      })
      if (raced.error)
        return apiJson(raced, { status: projectsErrorStatus(raced.error.code) })
      pageId = raced.data.id
    } else pageId = created.data.id
  }
  for (const entity of snapshot.entities) {
    const linked = await projects.software.link(
      auth.orgId,
      projectId,
      entity.id,
      {
        subjectType: 'wiki-page',
        subjectId: pageId,
        relation: 'documents',
      },
      { signal: request.signal }
    )
    if (linked.error)
      return apiJson(linked, { status: projectsErrorStatus(linked.error.code) })
  }
  return apiJson(
    { data: { pageId }, error: null },
    { status: existing.error ? 201 : 200 }
  )
}
