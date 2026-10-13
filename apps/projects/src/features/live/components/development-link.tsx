import type { ActiveDeliveryWork } from '@876/projects/contracts'
import { primaryDevelopmentLink } from '@876/projects/primary-development-link'

export function DevelopmentLink({
  work,
  expanded,
}: {
  work: ActiveDeliveryWork
  expanded: boolean
}) {
  const link = primaryDevelopmentLink(work.developmentLinks)
  const label = link
    ? link.label ||
      (link.kind === 'pull-request'
        ? 'Pull request'
        : link.kind === 'commit'
          ? 'Commit'
          : work.branch || 'Branch')
    : work.branch
  if (!label && !work.run?.baseRevision) return null
  const text = link?.kind === 'commit' ? label?.slice(0, 7) : label
  return (
    <div className="text-fg-muted mt-3 flex min-w-0 flex-wrap items-center gap-x-3 text-xs">
      {link?.url ? (
        <a
          href={link.url}
          className="min-w-0 truncate underline"
          title={label ?? undefined}
        >
          {text}
        </a>
      ) : label ? (
        <span className="min-w-0 truncate font-mono" title={label}>
          {text}
        </span>
      ) : null}
      {expanded && work.run?.baseRevision ? (
        <span>
          Base <code>{work.run.baseRevision.slice(0, 7)}</code>
        </span>
      ) : null}
    </div>
  )
}
