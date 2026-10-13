import { parseStoredRichDoc } from '@876/projects-ui/richdoc/format'
import { Markdown } from '@876/ui/markdown'
import { normalizeDocumentNewlines } from '@876/projects/document-quality'
import type { UiWikiPage } from '@/types/collaboration'
import { StatusDot } from '@/design-system/data/status-dot'

import { RichDocView } from './richdoc-view'

export function WikiPageView({
  page,
  bodyMarkdown,
}: {
  page: UiWikiPage
  bodyMarkdown: string
}) {
  const richdoc =
    page.contentFormat === 'richdoc' ? parseStoredRichDoc(page.content) : null
  return (
    <article data-slot="wiki-page-view" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="projects-page-title">{page.title}</h1>
        <StatusDot tone="info">Revision {page.currentRevision}</StatusDot>
      </header>
      {richdoc ? (
        <RichDocView
          value={richdoc}
          headingOffset={1}
          projectId={page.projectId}
        />
      ) : (
        <Markdown content={normalizeDocumentNewlines(bodyMarkdown)} />
      )}
    </article>
  )
}
