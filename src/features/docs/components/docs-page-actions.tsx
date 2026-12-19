'use client'

import { useEffect, useRef, useState } from 'react'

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
  const mountedRef = useRef(true)
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [linkCopied, setLinkCopied] = useState(false)
  const linkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (resetTimerRef.current !== null) {
        clearTimeout(resetTimerRef.current)
        resetTimerRef.current = null
      }
      if (linkTimerRef.current !== null) {
        clearTimeout(linkTimerRef.current)
        linkTimerRef.current = null
      }
    }
  }, [])

  return (
    <div className="flex shrink-0 items-center gap-3">
      <button
        type="button"
        className={actionClass}
        onClick={() => {
          void navigator.clipboard.writeText(markdown).then(() => {
            if (!mountedRef.current) return
            setCopied(true)
            if (resetTimerRef.current !== null)
              clearTimeout(resetTimerRef.current)
            resetTimerRef.current = setTimeout(() => {
              resetTimerRef.current = null
              setCopied(false)
            }, 2000)
          })
        }}
      >
        {copied ? 'Copied' : 'Copy as Markdown'}
      </button>
      <button
        type="button"
        className={actionClass}
        onClick={() => {
          const link = window.location.href
          void navigator.clipboard.writeText(link).then(() => {
            if (!mountedRef.current) return
            setLinkCopied(true)
            if (linkTimerRef.current !== null)
              clearTimeout(linkTimerRef.current)
            linkTimerRef.current = setTimeout(() => {
              linkTimerRef.current = null
              setLinkCopied(false)
            }, 2000)
          })
        }}
      >
        {linkCopied ? 'Link copied' : 'Copy link'}
      </button>
      <a href={markdownHref} className={actionClass}>
        View as Markdown
      </a>
    </div>
  )
}
