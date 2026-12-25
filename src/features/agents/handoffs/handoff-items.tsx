import Link from 'next/link'
import type { OutsidePullRequest, WorkHandoff } from '@876/projects/contracts'
import { Badge } from '@/design-system/primitives/badge'
import {
  HANDOFF_ITEM_STATUS,
  handoffAgo,
  outsidePullRequestStatus,
} from './handoff-status'

const linkClass =
  'text-info focus-visible:outline-info rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2'

function pullRequestLabel(url: string): string {
  const number = /\/pull\/(\d+)/.exec(url)?.[1]
  return number ? `Pull request #${number}` : 'Pull request'
}

/** Every phase of a handoff: its Issues, pull request and last message. */
export function HandoffItems({
  handoff,
  now,
  pullRequests = [],
}: {
  handoff: WorkHandoff
  now: number
  pullRequests?: readonly OutsidePullRequest[]
}) {
  return (
    <div className="space-y-4">
      <ol className="divide-line divide-y">
        {handoff.items.map((item) => {
          const status = HANDOFF_ITEM_STATUS[item.status]
          const at = item.finishedAt ?? item.messageAt ?? item.startedAt
          // The agent may never have said which pull request it opened.
          const open = pullRequests.find(
            (pullRequest) => pullRequest.handoffPosition === item.position
          )
          const url = item.pullRequestUrl ?? open?.url
          const review = open ? outsidePullRequestStatus(open) : null
          return (
            <li
              key={item.position}
              className="text-small min-w-0 space-y-1 py-3 first:pt-0 last:pb-0"
            >
              <div className="flex min-w-0 items-start gap-2">
                <span className="text-fg-muted shrink-0 tabular-nums">
                  {item.position}.
                </span>
                <span className="text-fg min-w-0 flex-1 font-medium break-words">
                  {item.title}
                </span>
                <Badge variant="dot" tone={status.tone}>
                  {status.label}
                </Badge>
              </div>
              {item.message ? (
                <p className="text-fg-muted break-words whitespace-pre-wrap">
                  {item.message}
                </p>
              ) : null}
              <div className="text-fg-muted text-caption flex flex-wrap gap-x-3 gap-y-1">
                {item.issueKeys.map((issueKey) => (
                  <Link
                    key={issueKey}
                    href={`/issues/${encodeURIComponent(issueKey)}`}
                    className={linkClass}
                  >
                    {issueKey}
                  </Link>
                ))}
                {url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className={linkClass}
                  >
                    {pullRequestLabel(url)}
                  </a>
                ) : null}
                {review ? <span>{review.text}</span> : null}
                {at === null ? null : (
                  <time
                    suppressHydrationWarning
                    dateTime={new Date(at * 1000).toISOString()}
                  >
                    {handoffAgo(at, now)}
                  </time>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      <p className="text-fg-muted text-caption">
        {[handoff.model, handoff.key && `Key ends in ${handoff.key.lastFour}`]
          .filter(Boolean)
          .join(' · ')}
      </p>
    </div>
  )
}
