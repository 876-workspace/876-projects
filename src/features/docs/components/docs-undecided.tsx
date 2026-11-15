import Link from 'next/link'
import type { DocsUndecided } from '@876/projects/contracts'
import { docsPageHref } from '@/features/docs/docs-tree'
import { DocsUndecidedAction } from './docs-undecided-action'

const linkClass =
  'focus-visible:outline-info rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2'

/** Choices the code makes that nobody decided. */
export function DocsUndecidedView({
  data,
  projectId,
}: {
  data: DocsUndecided
  projectId: string
}) {
  const projectBase = `/projects/${encodeURIComponent(projectId)}`
  return (
    <ul className="divide-line divide-y">
      {data.items.map((item) => (
        <li key={item.id} className="space-y-1 py-4">
          <p className="text-fg-muted text-small">Nobody decided this</p>
          <p className="text-fg text-small font-medium">{item.question}</p>
          {item.behaviour ? (
            <p className="text-fg text-small">{item.behaviour}</p>
          ) : null}
          {item.pageKey && item.pageTitle ? (
            <p className="text-small">
              <Link
                className={linkClass}
                href={docsPageHref(`${projectBase}/docs`, item.pageKey)}
              >
                {item.pageTitle}
              </Link>
            </p>
          ) : null}
          <DocsUndecidedAction
            projectId={projectId}
            itemId={item.id}
            proposedDecisionId={item.proposedDecisionId}
            canPropose={item.runId !== null}
          />
        </li>
      ))}
    </ul>
  )
}
