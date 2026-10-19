import { Markdown } from '@876/ui/markdown'
import type { DocsDraftDiff } from '@876/projects/contracts'
import { normalizeDocumentNewlines } from '@876/projects/document-quality'
import { formatDateTime } from '@876/projects-ui/format-date'
import { projects } from '@/lib/clients/projects'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { ProjectsEmptyState } from '@/design-system/surfaces/projects-empty-state'

export async function DocsRevisionsData({
  orgId,
  projectId,
  pageId,
}: {
  orgId: string
  projectId: string
  pageId: string
}) {
  const result = await projects.docs.revisions(orgId, projectId, pageId, {
    limit: 50,
  })
  if (result.error)
    return (
      <ProjectsNotice
        title="Revision history unavailable"
        description={result.error.message}
      />
    )
  if (result.data.length === 0)
    return (
      <ProjectsEmptyState
        title="No revisions yet"
        description="Published revisions appear here after the first merge."
      />
    )
  return (
    <ol className="flex flex-col gap-2">
      {result.data.map((revision) => (
        <li
          key={revision.id}
          className="border-fg/10 flex flex-col gap-0.5 rounded-md border px-3 py-2"
        >
          <p className="text-fg text-[13.5px] font-medium">
            {revision.state}
            {revision.branch ? ` · ${revision.branch}` : ''}
            {revision.mergeRevision
              ? ` · ${revision.mergeRevision.slice(0, 7)}`
              : ''}
          </p>
          <p className="text-fg-muted text-[12.5px]">
            {formatDateTime(revision.createdAt)}
            {revision.runId ? ` · run ${revision.runId}` : ''}
            {revision.pullRequestUrl ? (
              <>
                {' · '}
                <a
                  href={revision.pullRequestUrl}
                  className="underline underline-offset-4"
                >
                  pull request
                </a>
              </>
            ) : null}
          </p>
          {revision.reason ? (
            <p className="text-fg-muted mt-0.5 text-[12.5px]">
              {revision.reason}
            </p>
          ) : null}
          <p className="text-fg-muted text-[11.5px]">
            drafted by {revision.draftedBy.kind}
            {revision.draftedBy.kind === 'execution' && revision.draftedBy.id
              ? ` ${revision.draftedBy.id}`
              : revision.draftedBy.id
                ? ` (${revision.draftedBy.id})`
                : ''}
          </p>
        </li>
      ))}
    </ol>
  )
}

export async function DocsDraftReview({
  orgId,
  projectId,
  pageId,
  runId,
}: {
  orgId: string
  projectId: string
  pageId: string
  runId: string
}) {
  const result = await projects.docs.reviewDraft(
    orgId,
    projectId,
    pageId,
    runId
  )
  if (result.error?.code === 'projects/docs-revision-not-found') return null
  if (result.error)
    return (
      <ProjectsNotice
        title="Draft review unavailable"
        description={result.error.message}
      />
    )
  const { revision, diff } = result.data
  return (
    <section aria-label="Draft under review" className="mt-8">
      <h2 className="text-fg text-[17px] font-semibold tracking-tight">
        Draft under review
      </h2>
      <p className="text-fg-muted mt-1 text-[12.5px]">
        Run {revision.runId}
        {revision.branch ? ` · ${revision.branch}` : ''} · drafted{' '}
        {formatDateTime(revision.createdAt)}
      </p>
      <div className="mt-4 flex flex-col gap-6">
        {diff.map((entry) => (
          <DocsDiffEntry key={entry.key} entry={entry} />
        ))}
      </div>
    </section>
  )
}

function DocsDiffEntry({ entry }: { entry: DocsDraftDiff }) {
  return (
    <div className="min-w-0">
      <p className="text-fg text-[14px] font-medium">
        {entry.afterTitle ?? entry.beforeTitle ?? entry.key}{' '}
        <span className="text-fg-muted font-normal">· {entry.change}</span>
      </p>
      {entry.change !== 'added' && entry.beforeBody ? (
        <div className="border-fg/15 mt-2 border-l-2 pl-3">
          <p className="text-fg-muted text-[12px] tracking-wide uppercase">
            Before
          </p>
          <Markdown content={normalizeDocumentNewlines(entry.beforeBody)} />
        </div>
      ) : null}
      {entry.change !== 'removed' && entry.afterBody ? (
        <div className="border-fg/25 mt-2 border-l-2 pl-3">
          <p className="text-fg-muted text-[12px] tracking-wide uppercase">
            After
          </p>
          <Markdown content={normalizeDocumentNewlines(entry.afterBody)} />
        </div>
      ) : null}
    </div>
  )
}
