'use client'

import { useState } from 'react'

const actionClass =
  'text-fg-muted hover:text-fg text-small focus-visible:outline-info rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2'

/** Quiet page actions beside the title: copy the page as Markdown, or open it. */
export function DocsPageActions({
  markdown,
  markdownHref,
}: {
  markdown: string
  markdownHref: string
}) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex shrink-0 items-center gap-3">
      <button
        type="button"
        className={actionClass}
        onClick={() => {
          void navigator.clipboard.writeText(markdown).then(() => {
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          })
        }}
      >
        {copied ? 'Copied' : 'Copy as Markdown'}
      </button>
      <a href={markdownHref} className={actionClass}>
        View as Markdown
      </a>
    </div>
  )
}
