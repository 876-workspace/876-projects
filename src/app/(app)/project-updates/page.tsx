import Link from 'next/link'
import {
  PROJECT_UPDATE_DIGEST_KEY,
  statusUpdateFeedQuerySchema,
  type StatusUpdateFeedQuery,
} from '@876/projects/contracts'
import { Callout } from '@/design-system/data/callout'
import { Card, CardContent } from '@/design-system/data/card'
import { NativeSelect } from '@/design-system/forms/native-select'
import {
  Page,
  PageBack,
  PageDescription,
  PageHeader,
  PageTitle,
} from '@/design-system/layout/page'
import { Badge } from '@/design-system/primitives/badge'
import { Button } from '@/design-system/primitives/button'
import {
  FollowUpdateSubject,
  WeeklyUpdateDigest,
} from '@/features/projects/updates/update-feed-controls'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'

export const metadata = { title: 'Project updates' }

function feedHref(query: Partial<StatusUpdateFeedQuery>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && key !== 'limit') search.set(key, String(value))
  return `/project-updates${search.size ? `?${search}` : ''}`
}

export default async function ProjectUpdatesPage({
  searchParams,
}: {
  searchParams: Promise<{
    mode?: string
    teamId?: string
    projectId?: string
    health?: string
    after?: string
  }>
}) {
  await requireAppAccess({ module: 'projects', permission: 'projects.view' })
  const { orgId, userId } = await requireProjectsContext()
  const input = await searchParams
  const parsed = statusUpdateFeedQuerySchema.safeParse({
    mode: input.mode || undefined,
    teamId: input.teamId || undefined,
    projectId: input.projectId || undefined,
    health: input.health || undefined,
    after: input.after || undefined,
  })
  const query = parsed.success
    ? parsed.data
    : statusUpdateFeedQuerySchema.parse({})
  const { after: _after, ...filter } = query
  const [feed, teams, currentProjects, digest] = await Promise.all([
    projects.statusUpdates.feed(orgId, query),
    projects.teams.list(orgId, { limit: 100, includeRetired: false }),
    projects.projects.list(orgId, { limit: 100 }),
    projects.preferences.retrieve(orgId, PROJECT_UPDATE_DIGEST_KEY, { userId }),
  ])
  const teamOptions = teams.data?.data ?? []
  const projectOptions = currentProjects.data?.data ?? []

  return (
    <Page>
      <PageBack href="/projects" label="Projects" />
      <PageHeader>
        <PageTitle>Project updates</PageTitle>
        <PageDescription>
          Read published updates from Projects and Initiatives across this
          workspace.
        </PageDescription>
      </PageHeader>
      <div className="max-w-4xl space-y-4">
        <nav aria-label="Update feeds" className="flex gap-4">
          <Link
            aria-current={query.mode === 'following' ? 'page' : undefined}
            className="underline"
            href={feedHref({ ...filter, mode: 'following' })}
          >
            Following
          </Link>
          <Link
            aria-current={query.mode === 'recent' ? 'page' : undefined}
            className="underline"
            href={feedHref({ ...filter, mode: 'recent' })}
          >
            Recent
          </Link>
        </nav>
        {digest.data ? (
          <WeeklyUpdateDigest
            key={`${orgId}:${digest.data.revision ?? 0}`}
            organizationId={orgId}
            initial={{
              enabled: digest.data.value === true,
              revision: digest.data.revision ?? 0,
            }}
          />
        ) : digest.error ? (
          <p className="text-fg-muted text-small">
            The weekly digest setting is unavailable.
          </p>
        ) : null}
        <form
          className="flex flex-wrap items-end gap-3"
          aria-label="Filter updates"
        >
          <input type="hidden" name="mode" value={query.mode} />
          <label className="text-small grid gap-1">
            Team
            <NativeSelect name="teamId" defaultValue={query.teamId ?? ''}>
              <option value="">All teams</option>
              {query.teamId &&
              !teamOptions.some((team) => team.id === query.teamId) ? (
                <option value={query.teamId}>Selected team</option>
              ) : null}
              {teamOptions.map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label className="text-small grid gap-1">
            Project
            <NativeSelect name="projectId" defaultValue={query.projectId ?? ''}>
              <option value="">All projects</option>
              {query.projectId &&
              !projectOptions.some(
                (project) => project.id === query.projectId
              ) ? (
                <option value={query.projectId}>Selected project</option>
              ) : null}
              {projectOptions.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </NativeSelect>
          </label>
          <label className="text-small grid gap-1">
            Health
            <NativeSelect name="health" defaultValue={query.health ?? ''}>
              <option value="">Any health</option>
              <option value="on-track">On track</option>
              <option value="at-risk">At risk</option>
              <option value="off-track">Off track</option>
            </NativeSelect>
          </label>
          <Button type="submit" variant="outline">
            Apply filters
          </Button>
          {filter.teamId || filter.projectId || filter.health ? (
            <Link href={feedHref({ mode: query.mode })} className="underline">
              Clear
            </Link>
          ) : null}
        </form>
        {feed.error || !feed.data ? (
          <Callout tone="negative" role="alert" label="Updates unavailable">
            {feed.error?.message ?? 'The feed could not be loaded.'}{' '}
            <Link href={feedHref(filter)} className="underline">
              Return to newest
            </Link>
          </Callout>
        ) : feed.data.items.length === 0 ? (
          <p className="text-small text-fg-muted">
            {query.mode === 'following'
              ? 'No matching updates from work you follow. You can follow work from Recent.'
              : 'No published updates match these filters.'}
          </p>
        ) : (
          <ul aria-label="Published updates" className="space-y-3">
            {feed.data.items.map((item) => (
              <li key={item.id}>
                <Card>
                  <CardContent>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-caption text-fg-muted">
                          {item.subjectType === 'project'
                            ? 'Project'
                            : 'Initiative'}
                        </p>
                        <Link
                          href={`/project-updates/${encodeURIComponent(item.id)}`}
                          className="font-medium underline"
                        >
                          {item.subjectName}
                        </Link>
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="outline">
                            {item.health.replaceAll('-', ' ')}
                          </Badge>
                          <time
                            className="text-caption text-fg-muted"
                            dateTime={new Date(
                              item.publishedAt * 1000
                            ).toISOString()}
                          >
                            {new Date(
                              item.publishedAt * 1000
                            ).toLocaleDateString('en', { timeZone: 'UTC' })}
                          </time>
                        </div>
                      </div>
                      <FollowUpdateSubject
                        subjectType={item.subjectType}
                        subjectId={item.subjectId}
                        followed={item.followed}
                        directlyFollowed={item.directlyFollowed}
                      />
                    </div>
                    <p className="text-small mt-2 line-clamp-3 break-words">
                      {item.excerpt}
                    </p>
                    <Link
                      className="text-small underline"
                      href={`/project-updates/${encodeURIComponent(item.id)}`}
                      aria-label={`Open published update from ${item.subjectName}`}
                    >
                      Open update
                    </Link>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
        {feed.data?.next ? (
          <Link
            href={feedHref({ ...filter, after: feed.data.next })}
            className="underline"
          >
            Older updates
          </Link>
        ) : null}
      </div>
    </Page>
  )
}
