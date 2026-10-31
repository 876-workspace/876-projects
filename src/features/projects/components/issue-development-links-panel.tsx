'use client'

import type { DevelopmentLink } from '@876/projects/contracts'
import { ExternalLink, GitCommitVertical } from '@/components/ui/icons'
import { useState } from 'react'

import type { PullRequestSummary } from '@876/projects/code'
import { PullRequestCard } from './issue-pull-request-card'
import { ProjectsRailSection } from '@/design-system/layout/projects-rail'

const GROUPS = [
  { kind: 'branch', title: 'Branches' },
  { kind: 'pull-request', title: 'Pull requests' },
  { kind: 'commit', title: 'Commits' },
  { kind: 'deploy', title: 'Deployments' },
] as const

export function groupDevelopmentLinks(links: readonly DevelopmentLink[]) {
  return GROUPS.map((group) => ({
    ...group,
    links: links
      .filter((link) =>
        group.kind === 'deploy'
          ? link.kind === 'deploy' || link.kind === 'deployment'
          : link.kind === group.kind
      )
      .sort((left, right) => right.updatedAt - left.updatedAt || right.createdAt - left.createdAt),
  })).filter((group) => group.links.length > 0)
}

function linkState(link: DevelopmentLink): string | null {
  const metadata = link.metadata
  const state = link.kind === 'pull-request' && metadata?.draft === true && link.state === 'open'
    ? 'Draft'
    : link.state === 'succeeded'
      ? 'Succeeded'
      : link.state === 'failed'
        ? 'Failed'
        : link.state
          ? link.state.charAt(0).toUpperCase() + link.state.slice(1)
          : null
  const checks = typeof metadata?.checkSummary === 'string'
    ? metadata.checkSummary
    : null
  return [state, checks].filter(Boolean).join(' · ') || null
}

export function IssueDevelopmentLinksPanel({
  links,
  pullRequests = [],
}: {
  links: readonly DevelopmentLink[]
  pullRequests?: readonly PullRequestSummary[]
}) {
  const [showAll, setShowAll] = useState(false)
  const grouped = groupDevelopmentLinks(links)
  const pullRequest = grouped.find((group) => group.kind === 'pull-request')?.links[0]
  const summary = pullRequest
    ? `${pullRequest.label ?? `PR #${pullRequest.externalId ?? ''}`} ${pullRequest.state ?? ''}`.trim()
    : links.length
      ? `${links.length} linked`
      : 'None'
  const visible = showAll
    ? grouped
    : grouped.map((group) => ({ ...group, links: group.links.slice(0, 3) }))

  if (!links.length && !pullRequests.length) return null
  return (
    <ProjectsRailSection title="Development" summary={summary} defaultOpen>
      <div className="space-y-1">
        {pullRequests.map((pullRequest) => (
          <PullRequestCard key={pullRequest.id} pullRequest={pullRequest} />
        ))}
        {visible.map((group) => <div key={group.kind}>
          <p className="text-fg-muted text-tiny py-1 font-medium">{group.title}</p>
          {group.links.map((link) => (
          <div
            key={link.id}
            className="flex min-h-8 min-w-0 items-center gap-2 text-xs"
          >
            <GitCommitVertical
              aria-hidden="true"
              className="text-fg-muted size-4 shrink-0"
            />
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="focus-visible:outline-info text-fg min-w-0 flex-1 truncate rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {link.label ??
                (link.kind === 'pull-request' && link.externalId
                  ? `#${link.externalId}`
                  : link.url)}
            </a>
            {linkState(link) ? (
              <span className="text-fg-muted text-tiny shrink-0 capitalize">
                {linkState(link)}
              </span>
            ) : null}
            <ExternalLink
              aria-hidden="true"
              className="text-fg-muted size-3.5 shrink-0"
            />
          </div>
          ))}
        </div>)}
        {grouped.some((group) => group.links.length > 3) ? (
          <button
            type="button"
            className="focus-visible:outline-info text-fg-muted hover:text-fg inline-flex h-8 cursor-pointer items-center rounded-md px-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2"
            onClick={() => setShowAll((value) => !value)}
          >
            {showAll ? 'Show fewer' : 'Show all'}
          </button>
        ) : null}
      </div>
    </ProjectsRailSection>
  )
}
