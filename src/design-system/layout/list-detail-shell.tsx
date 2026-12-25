'use client'

import * as React from 'react'
import { usePathname, useSelectedLayoutSegments } from 'next/navigation'

import { cn } from '@/lib/utils'

/**
 * A Next segment that is part of the URL, as opposed to a route group
 * (`(group)`) or a parallel-route slot (`@slot`), which `useSelectedLayoutSegments`
 * also reports but which never appear in the path.
 */
function isRouteSegment(segment: string): boolean {
  return !segment.startsWith('(') && !segment.startsWith('@')
}

/**
 * The URL segments below the layout this is called from, with route groups and
 * parallel slots removed.
 *
 * A list/detail shell decides whether a record is open from the URL alone, so
 * a `(list)` group wrapping the index page must not read as "a record is
 * open". Every shell derives its state from this hook rather than filtering
 * segments itself, so the rule lives in one place.
 */
export function useDetailSegments(): string[] {
  const segments = useSelectedLayoutSegments()
  return React.useMemo(() => segments.filter(isRouteSegment), [segments])
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

/**
 * The URL segments below `basePath`, read from the pathname.
 *
 * Use this instead of `useDetailSegments` from a component rendered inside a
 * parallel-route slot: `useSelectedLayoutSegments` there reports the slot's own
 * tree, not the detail route beside it, so the list would never see a record
 * open.
 */
export function usePathDetailSegments(basePath: string): string[] {
  const pathname = usePathname()
  return React.useMemo(() => {
    const prefix = basePath.endsWith('/') ? basePath : `${basePath}/`
    if (!pathname.startsWith(prefix)) return []

    return pathname
      .slice(prefix.length)
      .split('/')
      .filter(Boolean)
      .map(decodeSegment)
  }, [pathname, basePath])
}

export type ListDetailRoute = {
  /** URL segments below the shell's layout, route groups removed. */
  segments: string[]
  /** The record segment, or `null` on the index route. */
  detailKey: string | null
  /** Whether the detail panel is showing a record. */
  open: boolean
  /** Whether the active route replaces the whole shell (a full-page form). */
  takeover: boolean
}

/**
 * Resolves the shell's state from the URL.
 *
 * `takeoverSegments` names the routes that own the whole content area instead
 * of opening beside the list — a create or edit form, typically. They keep the
 * section's URL prefix so the sidebar stays put, but the list and toolbar
 * stand down.
 */
export function useListDetailRoute(
  takeoverSegments: readonly string[] = []
): ListDetailRoute {
  const segments = useDetailSegments()
  const takeover = segments.some((segment) =>
    takeoverSegments.includes(segment)
  )

  return {
    segments,
    detailKey: takeover ? null : (segments[0] ?? null),
    open: !takeover && segments.length > 0,
    takeover,
  }
}

/** Width of the list column once a record is open. */
export type ListDetailListWidth = 'narrow' | 'wide'

/**
 * How a list/detail section presents its surfaces.
 *
 * - `sheet` — one white sheet: the host gives up its page padding and the
 *   panes run edge to edge, separated by the list column's hairline.
 * - `cards` — the host keeps the page gap: the table and an open record are
 *   cards on the gray canvas. (Default.)
 * - `workspace` — Console's registry treatment: closed, a carded list page on
 *   the canvas; open, a viewport-fitted workspace whose list region and flat
 *   detail pane meet at a single separator and scroll independently, while the
 *   canvas remains visible at the page edges.
 */
export type ListDetailPresentation = 'sheet' | 'cards' | 'workspace'

const LIST_WIDTHS: Record<ListDetailListWidth, string> = {
  narrow:
    '@3xl/list-detail:grid-cols-[16rem_minmax(0,1fr)] @6xl/list-detail:grid-cols-[18rem_minmax(0,1fr)]',
  wide: '@3xl/list-detail:grid-cols-[18rem_minmax(0,1fr)] @6xl/list-detail:grid-cols-[20rem_minmax(0,1fr)]',
}

export type ListDetailShellProps = {
  /** Whether a record is open. Resolve it with `useListDetailRoute`. */
  open: boolean
  /**
   * The section toolbar. It stays mounted and fully visible whether or not a
   * record is open — collapsing the list must not take the section's actions
   * with it.
   */
  toolbar?: React.ReactNode
  /** Optional sub-navigation rendered between the toolbar and the list. */
  subnav?: React.ReactNode
  /** The list column: a full-width table when closed, a condensed list when open. */
  list: React.ReactNode
  /** The detail column: whatever route is active below the shell's layout. */
  detail: React.ReactNode
  /** Width of the list column while open. Defaults to `wide`. */
  listWidth?: ListDetailListWidth
  /**
   * How the section presents its surfaces; see `ListDetailPresentation`.
   * Defaults to `cards`.
   */
  presentation?: ListDetailPresentation
  /**
   * Back-compat alias for `presentation`: `true` selects `sheet`, `false`
   * selects `cards`. `presentation` wins when both are given.
   */
  bleed?: boolean
  className?: string
}

/**
 * The persistent frame for a list/detail section — a table that narrows into a
 * sidebar list when a record opens beside it.
 *
 * Render it from the section's **layout**, never from a page, so the toolbar
 * and list survive every navigation below it: opening a record, switching
 * tabs, and closing again never remount or refetch the list. That persistence
 * is also what makes the transition possible — the list column is one element
 * whose grid track animates from full width down to sidebar width, rather than
 * two trees swapping places.
 *
 * The breakpoint is a **container** query, not a viewport one. The shell sits
 * inside an app frame with a sidebar and, in some apps, a widget rail, so how
 * much room it actually has is not something the viewport width can answer.
 *
 * ```tsx
 * export default function CustomersLayout({ children }: { children: ReactNode }) {
 *   return <CustomersShell list={<CustomerListData />}>{children}</CustomersShell>
 * }
 * ```
 */
export function ListDetailShell({
  open,
  toolbar,
  subnav,
  list,
  detail,
  listWidth = 'wide',
  presentation,
  bleed = false,
  className,
}: ListDetailShellProps) {
  const mode: ListDetailPresentation =
    presentation ?? (bleed ? 'sheet' : 'cards')
  const sheet = mode === 'sheet'
  const workspace = mode === 'workspace'
  // Open, the sheet and the workspace both paint the columns themselves and
  // touch them together; the carded host keeps its gap and its cards.
  const surfaceOpen = open && (sheet || workspace)
  // A sheet host paints its surfaces in both states — the closed table is the
  // same sheet the open panes are, and the pinned chrome sits on it either way.
  // A workspace host keeps its page rhythm closed and only takes the surface
  // while a record is open.
  const surface = sheet || surfaceOpen

  return (
    // The container query is measured on this wrapper, and the grid that reads
    // it is the child. An element cannot query its own container, so the two
    // cannot be the same node.
    <div
      data-slot="list-detail-shell"
      data-state={open ? 'open' : 'closed'}
      data-presentation={mode}
      data-bleed={sheet ? 'true' : undefined}
      data-console-ds=""
      className={cn(
        '@container/list-detail min-h-0',
        // Closed, the shell grows to the page column's height so the list's
        // footer can reach the bottom; the chain below carries it down.
        !open && 'md:flex md:flex-1 md:flex-col',
        // Open, the split view is a viewport-fitted two-pane surface: the page
        // does not scroll, each pane does. Below the two-column breakpoint the
        // panes stack, so the shell takes the scroll instead — a clamped stack
        // with nothing scrollable simply hides its own tail.
        open &&
          '876-scroll-none h-full min-h-0 overflow-y-auto @3xl/list-detail:overflow-visible',
        className
      )}
    >
      <div
        className={cn(
          '@3xl/list-detail:grid @3xl/list-detail:min-h-0',
          open && '@3xl/list-detail:h-full',
          '@3xl/list-detail:grid-rows-[minmax(0,1fr)]',
          !open && 'md:flex-1',
          // Animating the track itself is what produces "the table closes in
          // and the card comes out": one grid, two column widths, 300ms
          // between them.
          '@3xl/list-detail:transition-[grid-template-columns,column-gap]',
          '@3xl/list-detail:duration-300 @3xl/list-detail:ease-out',
          // A surface host paints one rounded card around the columns. The
          // shell already supplies the page insets, so nothing else pads it.
          surface &&
            '@3xl/list-detail:border-line @3xl/list-detail:rounded-card @3xl/list-detail:overflow-hidden @3xl/list-detail:border',
          open
            ? cn(
                LIST_WIDTHS[listWidth],
                // Split, the two panes touch and the list column's right
                // hairline separates them. A gap here would put canvas
                // between two panels and give each one an edge.
                surfaceOpen
                  ? '@3xl/list-detail:gap-x-0'
                  : '@3xl/list-detail:gap-x-[var(--console-page-gap)]'
              )
            : '@3xl/list-detail:grid-cols-[minmax(0,1fr)_0fr] @3xl/list-detail:gap-x-0'
        )}
      >
        {/*
         * Open, each pane owns its own scroll and keeps its own position,
         * which is the whole point of the pattern: moving through a record
         * must not scroll the rows away, and moving through the rows must not
         * disturb the record. The toolbar stays pinned at the top of the rows.
         * Closed, the sheet scrolls with the page and the toolbar scrolls
         * away with it.
         */}
        <div
          data-slot="list-detail-list-column"
          className={cn(
            '@3xl/list-detail:col-start-1 @3xl/list-detail:row-start-1 @3xl/list-detail:flex @3xl/list-detail:min-h-0 @3xl/list-detail:min-w-0 @3xl/list-detail:flex-col',
            open &&
              '876-scroll-none @3xl/list-detail:h-full @3xl/list-detail:overflow-y-auto',
            surface && '@3xl/list-detail:bg-panel',
            // The right hairline is the split's only separator — it belongs
            // to the two-column state, never to the full-width sheet, where
            // it would draw a line down the viewport edge.
            surfaceOpen &&
              '@3xl/list-detail:border-line @3xl/list-detail:border-r'
          )}
        >
          {/*
           * Toolbar and subnav pin as one block. Stacking them as two sticky
           * elements would need the second to know the first's height, and any
           * fixed offset is wrong the moment the toolbar grows — a wrapped
           * title, or the search row this column is meant to carry.
           */}
          <div
            data-slot="list-detail-list-chrome"
            className={cn(
              '@3xl/list-detail:shrink-0',
              open &&
                '@3xl/list-detail:sticky @3xl/list-detail:top-0 @3xl/list-detail:z-10 @3xl/list-detail:pb-2',
              surface
                ? // The chrome sits *on* the sheet now, so it is painted the
                  // sheet's white and inset to the same 1rem as the rows
                  // below it — in both states, so opening a record never
                  // shifts the toolbar. The toolbar already carries its own
                  // bottom margin, so the block adds none.
                  '@3xl/list-detail:bg-panel @3xl/list-detail:px-card @3xl/list-detail:pt-card @3xl/list-detail:pb-0'
                : open && '@3xl/list-detail:bg-frame'
            )}
          >
            {toolbar}
            {subnav}
          </div>

          {/*
           * Too narrow for the two columns to sit side by side: the record
           * takes the space and the rows stand down, because leaving the whole
           * table stacked above the card means scrolling past it to reach the
           * record that was just opened. The toolbar above stays — it names
           * the section and carries its actions at every width.
           */}
          {/*
           * The rows take their natural height and overflow the pane, which is
           * what gives the pane something to scroll. Sizing them to the
           * leftover space instead (`flex-1` with `min-h-0`) caps them at
           * exactly the visible height, and a list that never exceeds its pane
           * cannot scroll — the rows past the fold are simply clipped by the
           * card around them.
           */}
          <div
            className={cn(
              open
                ? 'hidden @3xl/list-detail:block'
                : '@3xl/list-detail:flex @3xl/list-detail:flex-1 @3xl/list-detail:flex-col'
            )}
          >
            {list}
          </div>
        </div>

        {/*
         * The record pane scrolls itself, so it is free to be a card, several
         * cards, or no card at all — nothing inside it needs a scrollbox of
         * its own, and nothing it contains can push the page taller.
         */}
        <div
          data-slot="list-detail-detail-column"
          className={cn(
            '@3xl/list-detail:col-start-2 @3xl/list-detail:row-start-1',
            '@3xl/list-detail:min-h-0 @3xl/list-detail:min-w-0',
            open
              ? '876-scroll-none mt-4 @3xl/list-detail:mt-0 @3xl/list-detail:h-full @3xl/list-detail:overflow-y-auto'
              : 'hidden @3xl/list-detail:block @3xl/list-detail:overflow-hidden',
            surface && '@3xl/list-detail:bg-panel'
          )}
        >
          {detail}
        </div>
      </div>
    </div>
  )
}
