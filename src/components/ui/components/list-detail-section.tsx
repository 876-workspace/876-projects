'use client'

import * as React from 'react'

import { cn } from '../lib/utils.js'
import {
  ListDetailShell,
  useListDetailRoute,
  type ListDetailListWidth,
  type ListDetailPresentation,
} from './list-detail-shell.js'
import { Page } from './page.js'

export type ListDetailSectionProps = {
  /**
   * The section toolbar. It stays mounted whether or not a record is open, so
   * the section keeps its own title and actions beside the open record.
   */
  toolbar?: React.ReactNode
  /** Optional sub-navigation between the toolbar and the list. */
  subnav?: React.ReactNode
  /** The list column: a full table when closed, a `ListPane` when open. */
  list: React.ReactNode
  /** The active route below this layout — the detail column. */
  children: React.ReactNode
  /**
   * Segments that own the whole content area instead of opening beside the
   * list — a create or edit form, typically.
   */
  takeoverSegments?: readonly string[]
  listWidth?: ListDetailListWidth
  /**
   * How the section presents its surfaces — see `ListDetailPresentation`.
   * Defaults to `sheet`, the mode `bleed` has always selected here.
   */
  presentation?: ListDetailPresentation
  /**
   * Whether the host gives up its page padding so the shell paints the list
   * as one white sheet. Defaults to `true`. Pass `false` for directory-style
   * lists where the toolbar and pagination sit on the page canvas and only
   * the table (or each card) carries the white card surface.
   */
  bleed?: boolean
  /**
   * Height of the section. The default resolves against an `AppShell`, whose
   * main region has a definite height. A host whose main region *scrolls*
   * (Console's organization workspace) must pass a viewport measure instead —
   * `h-full` is a percentage and silently collapses to `auto` there, which
   * drops the list below the card rather than beside it.
   */
  className?: string
}

/**
 * A whole list/detail section, from the page container down.
 *
 * Render it from the section's **layout** so the toolbar and list survive
 * every navigation below it — opening a record, switching tabs, closing
 * again — and so the list column can animate from full width to sidebar
 * instead of two trees swapping places.
 *
 * ```tsx
 * export default function InvoicesLayout({ children }: { children: ReactNode }) {
 *   return (
 *     <ListDetailSection
 *       toolbar={<InvoicesToolbar />}
 *       list={
 *         <Suspense fallback={<InvoiceListSkeleton />}>
 *           <InvoiceListData />
 *         </Suspense>
 *       }
 *       takeoverSegments={['new', 'edit']}
 *     >
 *       {children}
 *     </ListDetailSection>
 *   )
 * }
 * ```
 */
function ListDetailSection({
  toolbar,
  subnav,
  list,
  children,
  takeoverSegments,
  listWidth,
  presentation,
  bleed = true,
  className,
}: ListDetailSectionProps) {
  const { open, takeover } = useListDetailRoute(takeoverSegments)

  // A takeover route owns the content area, so it must not be wrapped in this
  // section's page measure either.
  if (takeover) return children

  const mode: ListDetailPresentation =
    presentation ?? (bleed ? 'sheet' : 'cards')

  // Bleeding hosts give up their page padding in both states and the shell
  // takes it over: stacked it puts the same rhythm back, and from the
  // two-column breakpoint up the sheet runs edge to edge — the closed table
  // and the open panes are one white surface, so opening a record never swaps
  // a rounded card for square panes. A card border a reader could mistake for
  // the end of the content appears in neither state. Non-bleeding hosts keep
  // the page gutters and the canvas: the table (or each card) is the only
  // white surface, and the toolbar, search, and pagination sit on grey.
  // A workspace host keeps the page gutters too, and while a record is open it
  // gives up only the vertical rhythm so the workspace reaches from the
  // console bar to the bottom of the frame.
  return (
    <Page
      className={cn(
        open ? 'h-full min-h-0' : 'min-h-full',
        mode === 'sheet' && 'p-0',
        mode === 'workspace' && open && 'pt-0 pb-0',
        className
      )}
    >
      <ListDetailShell
        open={open}
        toolbar={toolbar}
        subnav={subnav}
        list={list}
        detail={children}
        listWidth={listWidth}
        presentation={mode}
      />
    </Page>
  )
}

export { ListDetailSection }
