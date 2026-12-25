import type * as React from 'react'

import { cn } from '@/lib/utils'

import { PageHeaderActions } from './page-header-actions'
import { SectionRowSlot } from './section-row-slot'

/**
 * The Console page header (D06): title and actions on one row, controls
 * (search, saved views, filters) on their own row under it. Server
 * compatible; only `PageHeader.Actions` is a client island.
 *
 * ```tsx
 * <PageHeader.Root>
 *   <PageHeader.Title><ResourceViewHeading … /></PageHeader.Title>
 *   <PageHeader.Actions actions={actions} />
 *   <PageHeader.Controls><ResourceViewSubbar /></PageHeader.Controls>
 * </PageHeader.Root>
 * ```
 */
function Root({ className, ...props }: React.ComponentProps<'header'>) {
  return (
    <>
      <header
        data-console-ds=""
        data-slot="page-header"
        className={cn('ds-page-header', className)}
        {...props}
      />
      <SectionRowSlot />
    </>
  )
}

/** The page's heading: a `ResourceViewHeading` or an `<h1>`. */
function Title({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="page-header-title"
      className={cn('ds-page-header-title', className)}
      {...props}
    />
  )
}

/** Search, the saved-views bar and filters, on their own row. */
function Controls({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="page-header-controls"
      className={cn('ds-page-header-controls', className)}
      {...props}
    />
  )
}

export const PageHeader = {
  Root,
  Title,
  Actions: PageHeaderActions,
  Controls,
}
