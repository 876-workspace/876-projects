'use client'

import type { DevelopmentLink } from '@876/projects/contracts'
import { Badge } from '@876/ui/badge'
import { Button } from '@876/ui/button'
import { ExternalLink, GitCommitVertical } from '@876/ui/icons'
import { useState } from 'react'

import { RailSection } from '@876/projects-ui/issue-rail'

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
    <RailSection title="Development" summary={summary} defaultOpen>
      <div className="space-y-1">
        {visible.map((link) => (
          <div
            key={link.id}
            className="flex min-h-8 min-w-0 items-center gap-2 text-xs"
          >
            <GitCommitVertical
              aria-hidden="true"
              className="text-muted-foreground size-4 shrink-0"
            />
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-info min-w-0 flex-1 truncate hover:underline"
            >
              {link.label ??
                (link.kind === 'pull-request' && link.externalId
                  ? `#${link.externalId}`
                  : link.url)}
            </a>
            {link.state ? (
              <Badge
                variant="outline"
                className="shrink-0 px-1.5 py-0 text-[0.6875rem] capitalize"
              >
                {link.state}
              </Badge>
            ) : null}
            <ExternalLink
              aria-hidden="true"
              className="text-muted-foreground size-3.5 shrink-0"
            />
          </div>
        ))}
        {links.length > 3 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-info h-8 px-1"
            onClick={() => setShowAll((value) => !value)}
          >
            {showAll ? 'Show fewer' : `Show ${links.length - 3} more`}
          </Button>
        ) : null}
      </div>
    </RailSection>
  )
}
