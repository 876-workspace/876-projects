import Link from 'next/link'
import { canAccessModule } from '@/lib/auth/access-context'
import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import {
  ExternalLink,
  GitCommitVertical,
  AlertCircle,
  CheckCircle,
} from '@/components/ui/icons'
import { PullRequestCard } from '@/features/projects/components/issue-pull-request-card'
import { Callout } from '@/design-system/data/callout'
import { SectionHeading } from '@/components/patterns/section'
import { Card, CardContent } from '@/design-system/data/card'

export async function ProjectCodeData({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const access = await requireAppAccess({})
  const result = await projects.code.getProjectCodeOverview(orgId, projectId)

  if (result.error) {
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Could not load Project code context"
      >
        {result.error.message}
      </Callout>
    )
  }

  const data = result.data

  return (
    <div className="flex flex-col gap-6">
      {/* 1. Mapped Repositories */}
      <section className="flex flex-col gap-3">
        <SectionHeading
          title="Mapped Repositories"
          detail="Source code repositories linked to this project."
        />
        {data.repositories.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.repositories.map((repo) => (
              <Card key={repo.repositoryId}>
                <CardContent>
                  <div className="flex min-h-[44px] flex-col justify-between gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-fg text-small truncate font-medium">
                        {repo.fullName ?? repo.name}
                      </span>
                      <span
                        className={`text-caption rounded px-1.5 py-0.5 font-medium tracking-wide uppercase ${
                          repo.access === 'active'
                            ? 'bg-success/15 text-success'
                            : 'bg-surface-muted text-fg-muted'
                        }`}
                      >
                        {repo.access}
                      </span>
                    </div>
                    <div className="text-fg-muted text-caption flex items-center gap-3">
                      {repo.defaultBranch ? (
                        <span>Branch: {repo.defaultBranch}</span>
                      ) : null}
                      {repo.isPrivate !== null ? (
                        <span>{repo.isPrivate ? 'Private' : 'Public'}</span>
                      ) : null}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card>
            <CardContent>
              <p className="text-fg-muted text-small">
                No repositories mapped to this project yet. Associate
                repositories in GitHub Settings.
              </p>
            </CardContent>
          </Card>
        )}
      </section>

      {/* 2. Failing Checks */}
      {data.failingChecks.length > 0 ? (
        <section className="flex flex-col gap-3">
          <SectionHeading
            title="Failing Checks"
            detail="Active pull requests with broken CI or checks."
          />
          <div className="flex flex-col gap-2">
            {data.failingChecks.map((fc) => (
              <div
                key={fc.pullRequestId}
                className="border-line bg-raised flex min-h-[44px] flex-wrap items-center justify-between gap-3 rounded-md border p-3"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <AlertCircle
                    aria-hidden="true"
                    className="text-danger size-5 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-fg text-small truncate font-medium">
                      {fc.repositoryName}#{fc.number}:{' '}
                      {fc.title ?? 'Untitled PR'}
                    </p>
                    <p className="text-fg-muted text-caption">
                      {fc.checksFailed} of {fc.checksTotal} checks failed
                      {fc.headSha ? ` on commit ${fc.headSha.slice(0, 7)}` : ''}
                    </p>
                  </div>
                </div>
                <Link
                  href={`/projects/${encodeURIComponent(projectId)}/issues`}
                  className="focus-visible:outline-info text-info inline-flex min-h-[44px] items-center text-xs hover:underline focus-visible:outline-2"
                >
                  View in Issues
                </Link>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* 3. Active Pull Requests */}
      <section className="flex flex-col gap-3">
        <SectionHeading
          title="Active Pull Requests"
          detail="Open pull requests delivering work for this project."
        />
        {data.activePullRequests.length ? (
          <div className="flex flex-col gap-3">
            {data.activePullRequests.map((pr) => (
              <PullRequestCard
                key={pr.id}
                pullRequest={pr}
                showDiffs={canAccessModule(access, 'git-diffs')}
              />
            ))}
          </div>
        ) : (
          <Card>
            <CardContent>
              <div className="flex items-center gap-2">
                <CheckCircle
                  aria-hidden="true"
                  className="text-success size-4"
                />
                <p className="text-fg-muted text-small">
                  No active pull requests for this project.
                </p>
              </div>
            </CardContent>
          </Card>
        )}
      </section>

      {/* 4. Recent Merges */}
      <section className="flex flex-col gap-3">
        <SectionHeading
          title="Recent Merges"
          detail="Recently merged pull requests for project work."
        />
        {data.recentMerges.length ? (
          <div className="divide-line border-line bg-raised flex flex-col divide-y rounded-md border">
            {data.recentMerges.map((pr) => (
              <div
                key={pr.id}
                className="flex min-h-[44px] flex-wrap items-center justify-between gap-3 p-3 text-xs"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <GitCommitVertical
                    aria-hidden="true"
                    className="text-fg-muted size-4 shrink-0"
                  />
                  <div className="min-w-0">
                    <a
                      href={pr.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="focus-visible:outline-info text-fg inline-flex min-h-[44px] items-center font-medium hover:underline focus-visible:outline-2"
                    >
                      <span className="truncate">
                        #{pr.number} {pr.title ?? 'Untitled'}
                      </span>
                      <ExternalLink
                        aria-hidden="true"
                        className="text-fg-muted ml-1 size-3.5 shrink-0"
                      />
                    </a>
                    <p className="text-fg-muted text-caption">
                      Merged{' '}
                      {pr.mergedAt
                        ? new Date(pr.mergedAt * 1000).toLocaleDateString()
                        : ''}
                      {pr.authorLogin ? ` by ${pr.authorLogin}` : ''}
                    </p>
                  </div>
                </div>
                <span className="bg-info/10 text-info text-caption rounded px-1.5 py-0.5 font-medium">
                  Merged
                </span>
              </div>
            ))}
          </div>
        ) : (
          <Card>
            <CardContent>
              <p className="text-fg-muted text-small">
                No merged pull requests recorded yet.
              </p>
            </CardContent>
          </Card>
        )}
      </section>

      {/* 5. Automation Scope */}
      <section className="flex flex-col gap-3">
        <SectionHeading
          title="Automation Scope"
          detail="Workflow rules managing development transitions for this project."
        />
        {data.automationScope.length ? (
          <div className="divide-line border-line bg-raised flex flex-col divide-y rounded-md border">
            {data.automationScope.map((rule) => (
              <div
                key={rule.id}
                className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 p-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="text-fg truncate font-medium">{rule.name}</p>
                  <p className="text-fg-muted text-caption">
                    Trigger: <code className="text-fg">{rule.trigger}</code> ·
                    Scope:{' '}
                    {rule.scope === 'project'
                      ? 'Project'
                      : 'Workspace (Tenant)'}
                  </p>
                </div>
                <span
                  className={`text-caption rounded px-1.5 py-0.5 font-medium ${
                    rule.mode === 'active'
                      ? 'bg-success/15 text-success'
                      : 'bg-warning/15 text-warning'
                  }`}
                >
                  {rule.mode.toUpperCase()}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <Card>
            <CardContent>
              <p className="text-fg-muted text-small">
                No development automation rules configured.
              </p>
            </CardContent>
          </Card>
        )}
      </section>
    </div>
  )
}
