import { parseStoredRichDoc } from '@876/projects-ui/richdoc/format'
import { Badge } from '@876/ui/badge'
import { Markdown } from '@876/ui/markdown'
import type { UiWikiPage } from '@/types/collaboration'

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
    <article data-slot="wiki-page-view" className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="876-page-title">{page.title}</h1>
        <Badge variant="info">Revision {page.currentRevision}</Badge>
      </header>
      {richdoc ? (
        <RichDocView
          value={richdoc}
          headingOffset={1}
          projectId={page.projectId}
        />
      ) : (
        <Markdown content={bodyMarkdown} />
      )}
    </article>
  )
}
