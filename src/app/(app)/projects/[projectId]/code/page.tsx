import type { Metadata } from 'next'
import { Suspense } from 'react'
import Link from 'next/link'
import {
  requireAppAccess,
  requireProjectsContext,
} from '@/lib/auth/require-projects-context'
import { projects } from '@/lib/clients/projects'
import { ProjectsSkeleton } from '@/design-system/surfaces/projects-skeleton'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ExternalLink, GitCommitVertical, AlertCircle, CheckCircle } from '@/components/ui/icons'
import { ProjectBreadcrumb } from '../_components/project-breadcrumb.js'
import { ProjectTabs } from '../_components/project-tabs.js'
import { PullRequestCard } from '@/features/projects/components/issue-pull-request-card'

export const metadata: Metadata = { title: 'Code · Project' }

type Props = {
  params: Promise<{ projectId: string }>
}

export default async function ProjectCodePage({ params }: Props) {
  await requireAppAccess({
    module: 'projects',
    permission: 'projects.view',
  })
  const { orgId } = await requireProjectsContext()
  const { projectId } = await params

  return (
    <div className="projects-page">
      <ProjectBreadcrumb projectId={projectId} />
      <ProjectTabs projectId={projectId} />
      <h1 className="projects-page-title">Code</h1>
      <Suspense fallback={<ProjectsSkeleton className="h-64" />}>
        <ProjectCodeData orgId={orgId} projectId={projectId} />
      </Suspense>
    </div>
  )
}

export async function ProjectCodeData({
  orgId,
  projectId,
}: {
  orgId: string
  projectId: string
}) {
  const result = await projects.code.getProjectCodeOverview(orgId, projectId)

  if (result.error) {
    return (
      <ProjectsNotice
        title="Could not load Project code context"
        description={result.error.message}
      />
    )
  }

  const data = result.data

  return (
    <div className="flex flex-col gap-6">
      {/* 1. Mapped Repositories */}
      <section className="flex flex-col gap-3">
        <ProjectsSectionHeading
          title="Mapped Repositories"
          detail="Source code repositories linked to this project."
        />
        {data.repositories.length ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.repositories.map((repo) => (
              <ProjectsCard key={repo.repositoryId}>
                <div className="flex min-h-[44px] flex-col justify-between gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-fg text-small font-medium truncate">
                      {repo.fullName ?? repo.name}
                    </span>
                    <span
                      className={`text-tiny rounded px-1.5 py-0.5 font-medium uppercase tracking-wide ${
                        repo.access === 'active'
                          ? 'bg-success/15 text-success'
                          : 'bg-surface-muted text-fg-muted'
                      }`}
                    >
                      {repo.access}
                    </span>
                  </div>
                  <div className="text-fg-muted text-tiny flex items-center gap-3">
                    {repo.defaultBranch ? (
                      <span>Branch: {repo.defaultBranch}</span>
                    ) : null}
                    {repo.isPrivate !== null ? (
                      <span>{repo.isPrivate ? 'Private' : 'Public'}</span>
                    ) : null}
                  </div>
                </div>
              </ProjectsCard>
            ))}
          </div>
        ) : (
          <ProjectsCard>
            <p className="text-fg-muted text-small">
              No repositories mapped to this project yet. Associate repositories
              in GitHub Settings.
            </p>
          </ProjectsCard>
        )}
      </section>

      {/* 2. Failing Checks */}
      {data.failingChecks.length > 0 ? (
        <section className="flex flex-col gap-3">
          <ProjectsSectionHeading
            title="Failing Checks"
            detail="Active pull requests with broken CI or checks."
          />
          <div className="flex flex-col gap-2">
            {data.failingChecks.map((fc) => (
              <div
                key={fc.pullRequestId}
                className="border-line bg-surface flex min-h-[44px] flex-wrap items-center justify-between gap-3 rounded-md border p-3"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <AlertCircle
                    aria-hidden="true"
                    className="text-danger size-5 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-fg text-small font-medium truncate">
                      {fc.repositoryName}#{fc.number}: {fc.title ?? 'Untitled PR'}
                    </p>
                    <p className="text-fg-muted text-tiny">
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
        <ProjectsSectionHeading
          title="Active Pull Requests"
          detail="Open pull requests delivering work for this project."
        />
        {data.activePullRequests.length ? (
          <div className="flex flex-col gap-3">
            {data.activePullRequests.map((pr) => (
              <PullRequestCard key={pr.id} pullRequest={pr} />
            ))}
          </div>
        ) : (
          <ProjectsCard>
            <div className="flex items-center gap-2">
              <CheckCircle aria-hidden="true" className="text-success size-4" />
              <p className="text-fg-muted text-small">
                No active pull requests for this project.
              </p>
            </div>
          </ProjectsCard>
        )}
      </section>

      {/* 4. Recent Merges */}
      <section className="flex flex-col gap-3">
        <ProjectsSectionHeading
          title="Recent Merges"
          detail="Recently merged pull requests for project work."
        />
        {data.recentMerges.length ? (
          <div className="divide-line border-line bg-surface flex flex-col divide-y rounded-md border">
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
                    <p className="text-fg-muted text-tiny">
                      Merged {pr.mergedAt ? new Date(pr.mergedAt * 1000).toLocaleDateString() : ''}
                      {pr.authorLogin ? ` by ${pr.authorLogin}` : ''}
                    </p>
                  </div>
                </div>
                <span className="bg-info/10 text-info rounded px-1.5 py-0.5 text-tiny font-medium">
                  Merged
                </span>
              </div>
            ))}
          </div>
        ) : (
          <ProjectsCard>
            <p className="text-fg-muted text-small">
              No merged pull requests recorded yet.
            </p>
          </ProjectsCard>
        )}
      </section>

      {/* 5. Automation Scope */}
      <section className="flex flex-col gap-3">
        <ProjectsSectionHeading
          title="Automation Scope"
          detail="Workflow rules managing development transitions for this project."
        />
        {data.automationScope.length ? (
          <div className="divide-line border-line bg-surface flex flex-col divide-y rounded-md border">
            {data.automationScope.map((rule) => (
              <div
                key={rule.id}
                className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 p-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="text-fg font-medium truncate">{rule.name}</p>
                  <p className="text-fg-muted text-tiny">
                    Trigger: <code className="text-fg">{rule.trigger}</code> · Scope:{' '}
                    {rule.scope === 'project' ? 'Project' : 'Workspace (Tenant)'}
                  </p>
                </div>
                <span
                  className={`rounded px-1.5 py-0.5 text-tiny font-medium ${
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
          <ProjectsCard>
            <p className="text-fg-muted text-small">
              No development automation rules configured.
            </p>
          </ProjectsCard>
        )}
      </section>
    </div>
  )
}
