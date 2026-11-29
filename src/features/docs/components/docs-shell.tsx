import type { ReactNode } from 'react'
import { SearchIcon } from '@/components/ui/icons'

/** Grid columns of the Docs shell (D03). */
export function docsShellColumns({
  reference,
  right,
}: {
  reference: boolean
  right: 'aside' | 'toc' | null
}): string {
  if (reference)
    return right
      ? 'lg:grid-cols-[minmax(240px,280px)_minmax(0,1fr)] xl:grid-cols-[minmax(260px,300px)_minmax(0,1fr)_minmax(360px,480px)]'
      : 'lg:grid-cols-[minmax(240px,280px)_minmax(0,1fr)] xl:grid-cols-[minmax(260px,300px)_minmax(0,1fr)]'
  return right === 'aside'
    ? 'lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[248px_minmax(0,1fr)_minmax(280px,360px)]'
    : right === 'toc'
      ? 'lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[248px_minmax(0,1fr)_208px]'
      : 'lg:grid-cols-[248px_minmax(0,1fr)]'
}

/**
 * The Docs reader's panes (D03). Reference sets (API, SDK, CLI, MCP tools) use
 * the full width: menu, article and a sticky code pane at 1280 px and wider.
 * Guides and other sets use two panes, with "On this page" at the right on
 * wide screens. Below 1280 px the right pane is hidden (the code panel stacks
 * in the article); below 1024 px the menu folds into a disclosure. The menu
 * pane scrolls on its own and never sideways.
 */
export function DocsShell({
  nav,
  children,
  toc,
  aside,
  reference = false,
}: {
  nav: ReactNode
  children: ReactNode
  toc?: ReactNode
  /** Replaces the table of contents in the right column (for example a code panel). */
  aside?: ReactNode
  /** A reference set: three panes and the full width. */
  reference?: boolean
}) {
  const rightColumn = aside ?? toc
  const right = aside ? 'aside' : toc ? 'toc' : null
  return (
    <div
      data-docs-shell={reference ? 'reference' : 'guide'}
      data-panes={rightColumn ? 3 : 2}
      className={`grid min-w-0 grid-cols-1 gap-8 pb-[calc(env(safe-area-inset-bottom)+4rem)] ${docsShellColumns({ reference, right })}`}
    >
      <div
        data-column="menu"
        className="min-w-0 overflow-x-hidden lg:sticky lg:top-4 lg:max-h-[calc(100svh-2rem)] lg:self-start lg:overflow-y-auto"
      >
        <details className="group lg:hidden" open={false}>
          <summary className="text-fg-muted text-small cursor-pointer list-none font-medium [&::-webkit-details-marker]:hidden">
            <span
              aria-hidden="true"
              className="mr-1 inline-block transition-transform group-open:rotate-90"
            >
              ▸
            </span>
            Pages
          </summary>
          <div className="mt-2">{nav}</div>
        </details>
        <div className="hidden lg:block">{nav}</div>
      </div>
      <div
        className={
          rightColumn && !reference ? 'max-w-[76ch] min-w-0' : 'w-full min-w-0'
        }
      >
        {children}
      </div>
      {rightColumn ? (
        <div className="hidden min-w-0 xl:block" data-column="right">
          <div className="sticky top-4 max-h-[calc(100svh-2rem)] overflow-y-auto">
            {rightColumn}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function DocsSearchForm({
  base,
  query,
  className = '',
}: {
  base: string
  query: string
  className?: string
}) {
  return (
    <form
      action={base}
      method="get"
      role="search"
      className={`relative w-full sm:max-w-72 ${className}`.trim()}
    >
      <label htmlFor="docs-search" className="sr-only">
        Search Docs
      </label>
      <SearchIcon
        aria-hidden="true"
        className="text-fg-subtle pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
      />
      <input
        id="docs-search"
        name="q"
        type="search"
        defaultValue={query}
        placeholder="Search Docs"
        autoComplete="off"
        className="ds-search border-line-strong bg-raised text-fg placeholder:text-fg-subtle focus-visible:outline-info h-control rounded-control text-body w-full border pr-3 pl-9 transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-1"
      />
    </form>
  )
}
