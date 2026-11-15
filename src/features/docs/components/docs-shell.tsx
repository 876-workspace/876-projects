import type { ReactNode } from 'react'

/**
 * Desktop Docs shell: persistent left nav, readable center column, right
 * table of contents. Long-form Docs render without admin-card wrapping;
 * rails go sticky on wide screens and stack on narrow ones.
 */
export function DocsShell({
  nav,
  children,
  toc,
  aside,
}: {
  nav: ReactNode
  children: ReactNode
  toc?: ReactNode
  /** Replaces the table of contents in the right column (for example a code panel). */
  aside?: ReactNode
}) {
  const rightColumn = aside ?? toc
  return (
    <div
      className={`grid min-w-0 grid-cols-1 gap-8 pb-[calc(env(safe-area-inset-bottom)+4rem)] lg:grid-cols-[248px_minmax(0,1fr)] ${
        rightColumn
          ? aside
            ? 'xl:grid-cols-[248px_minmax(0,1fr)_minmax(280px,360px)]'
            : 'xl:grid-cols-[248px_minmax(0,1fr)_208px]'
          : ''
      }`}
    >
      <div className="min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100svh-2rem)] lg:self-start lg:overflow-y-auto">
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
      <div className={rightColumn ? 'max-w-[76ch] min-w-0' : 'w-full min-w-0'}>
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
}: {
  base: string
  query: string
}) {
  return (
    <form
      action={base}
      method="get"
      role="search"
      className="w-full sm:max-w-72"
    >
      <label htmlFor="docs-search" className="sr-only">
        Search Docs
      </label>
      <input
        id="docs-search"
        name="q"
        type="search"
        defaultValue={query}
        placeholder="Search Docs"
        autoComplete="off"
        className="bg-fg/[0.04] text-fg placeholder:text-fg-muted focus-visible:outline-info text-small w-full rounded-md px-3 py-1.5 focus-visible:outline-2 focus-visible:outline-offset-1"
      />
    </form>
  )
}
