'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'

import { withLayerModeHref } from '../../docs-layers.js'
import { useDocsLayerMode } from '../../components/docs-layer-context.js'
import {
  isAllowedMarkdocHref,
  isAllowedMarkdocImageSrc,
} from '../url-safety.js'

const MARKDOC_LINK_CLASS =
  'text-info focus-visible:outline-info rounded-sm underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-1'

/**
 * Renders links only when `href` uses an allowlisted scheme (`https:`, `http:`,
 * `mailto:`, or relative URL). Uses `next/link` for internal docs navigation
 * (preserving `?view=built` in "How it's built" mode) and plain `<a>` for
 * `http(s):` and `mailto:` links.
 */
export function MarkdocLink({
  href,
  title,
  id,
  children,
}: {
  href?: string
  title?: string
  id?: string
  children?: ReactNode
}) {
  const mode = useDocsLayerMode()
  if (!isAllowedMarkdocHref(href)) {
    return <span>{children}</span>
  }
  const external = /^https?:\/\//i.test(href)
  const mailto = /^mailto:/i.test(href)
  if (external || mailto) {
    return (
      <a
        id={id}
        href={href}
        title={title}
        rel={external ? 'noopener noreferrer' : undefined}
        className={MARKDOC_LINK_CLASS}
      >
        {children}
      </a>
    )
  }
  const resolvedHref =
    mode === 'built' ? withLayerModeHref(href, mode) : href
  return (
    <Link
      id={id}
      href={resolvedHref}
      title={title}
      className={MARKDOC_LINK_CLASS}
    >
      {children}
    </Link>
  )
}

/**
 * Renders images only when `src` uses `https:`, `http:`, or a relative URL.
 * Drops `data:`, `javascript:`, `vbscript:`, etc. completely.
 */
export function MarkdocImage({
  src,
  alt = '',
  title,
  id,
}: {
  src?: string
  alt?: string
  title?: string
  id?: string
}) {
  if (!isAllowedMarkdocImageSrc(src)) {
    return null
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      id={id}
      src={src}
      alt={alt}
      title={title}
      loading="lazy"
      className="border-line my-3 h-auto max-w-full rounded-md border"
    />
  )
}

/** Scrollable styled container for GFM tables and `{% table %}` blocks. */
export function MarkdocTable({
  id,
  children,
}: {
  id?: string
  children?: ReactNode
}) {
  return (
    <div
      id={id}
      data-markdoc-tag="table"
      className="border-line my-4 max-w-full overflow-x-auto rounded-md border"
    >
      <table className="text-small w-full border-collapse text-left [&_tbody_tr]:border-line [&_tbody_tr]:border-t [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_td]:break-words [&_th]:bg-fg/[0.04] [&_th]:px-3 [&_th]:py-2 [&_th]:font-medium">
        {children}
      </table>
    </div>
  )
}

/** Styled fenced code block produced by Markdown fences outside `{% code %}`. */
export function MarkdocPre({
  id,
  'data-language': language,
  children,
}: {
  id?: string
  'data-language'?: string
  children?: ReactNode
}) {
  return (
    <div
      id={id}
      data-language={language}
      className="border-line bg-fg/[0.03] my-3 max-w-full overflow-hidden rounded-lg border"
    >
      {language ? (
        <div className="border-line text-fg-muted text-caption border-b px-3 py-1 font-mono uppercase">
          {language}
        </div>
      ) : null}
      <pre className="max-w-full min-w-0 overflow-auto p-3 text-[0.8125rem] leading-6 whitespace-pre">
        <code>{children}</code>
      </pre>
    </div>
  )
}
