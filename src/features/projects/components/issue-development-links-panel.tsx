'use client'

import type { DevelopmentLink } from '@876/projects/contracts'
import { ExternalLink, GitCommitVertical } from '@/components/ui/icons'
import { useState } from 'react'

import { ProjectsRailSection } from '@/design-system/layout/projects-rail'

export function IssueDevelopmentLinksPanel({
  links,
}: {
  links: readonly DevelopmentLink[]
}) {
  const [showAll, setShowAll] = useState(false)
  const pullRequest = links.find((link) => link.kind === 'pull-request')
  const summary = pullRequest
    ? `${pullRequest.label ?? `PR #${pullRequest.externalId ?? ''}`} ${pullRequest.state ?? ''}`.trim()
    : links.length
      ? `${links.length} linked`
      : 'None'
  const visible = showAll ? links : links.slice(0, 3)

  if (!links.length) return null
  return (
    <ProjectsRailSection title="Development" summary={summary} defaultOpen>
      <div className="space-y-1">
        {visible.map((link) => (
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
            {link.state ? (
              <span className="text-fg-muted text-tiny shrink-0 capitalize">
                {link.state}
              </span>
            ) : null}
            <ExternalLink
              aria-hidden="true"
              className="text-fg-muted size-3.5 shrink-0"
            />
          </div>
        ))}
        {links.length > 3 ? (
          <button
            type="button"
            className="focus-visible:outline-info text-fg-muted hover:text-fg inline-flex h-8 cursor-pointer items-center rounded-md px-1 text-xs focus-visible:outline-2 focus-visible:outline-offset-2"
            onClick={() => setShowAll((value) => !value)}
          >
            {showAll ? 'Show fewer' : `Show ${links.length - 3} more`}
          </button>
        ) : null}
      </div>
    </ProjectsRailSection>
  )
}
