import type * as React from 'react'

import { cn } from '@/lib/utils'

import type { PageAction } from '../actions/types'
import { PageHeader } from '../page-header/page-header'
import { SectionRowSlot } from '../page-header/section-row-slot'
import { PageChrome, type PageChromeDeclaration } from '../shell/page-chrome'
import { QuickActions } from './quick-actions'
import { RecordHero, type RecordStatus } from './record-hero'
import { RecordTabs } from './record-tabs'

/**
 * A record page's anatomy (Phase 6, D05, D06, D08): a header (identity,
 * status, meta), quick actions, tabs and content. Server compatible; the
 * actions, quick actions and tabs are client islands.
 *
 * ```tsx
 * <RecordDetail.Root>
 *   <RecordDetail.Header media={…} title={name} status={…} meta={[…]} actions={actions} />
 *   <RecordDetail.QuickActions actions={quick} />
 *   <RecordDetail.Tabs tabs={tabs} />
 *   <RecordDetail.Content>{children}</RecordDetail.Content>
 * </RecordDetail.Root>
 * ```
 *
 * On compact the header is a hero under the `record` top bar; the actions go
 * to the bar's capsule (Edit as the primary icon, the rest in `⋯`), and the
 * bar's title capsule shows the name once the hero scrolls away. A nested
 * page that declares its own `PageChrome` and actions wins over the record's.
 */
function Root({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-console-ds=""
      data-slot="record-detail"
      className={cn('ds-record-detail', className)}
      {...props}
    />
  )
}

function Header({
  media,
  title,
  name,
  titleMark,
  subtitle,
  back,
  status,
  meta,
  actions,
  className,
}: {
  media?: React.ReactNode
  title: React.ReactNode
  /** The name for the top bar's title capsule; defaults to a string title. */
  name?: string
  /** The mark the title capsule draws before the name. */
  titleMark?: PageChromeDeclaration['titleMark']
  /** The small line under the name in the title capsule. */
  subtitle?: string
  /** Overrides the resolver's back (the parent route). */
  back?: PageChromeDeclaration['back']
  status?: RecordStatus | null
  meta?: React.ReactNode[]
  /** Built on the server after its permission checks. */
  actions?: readonly PageAction[]
  className?: string
}) {
  return (
    <>
      <PageChrome
        config="record"
        title={name ?? (typeof title === 'string' ? title : undefined)}
        titleMark={titleMark}
        subtitle={subtitle}
        back={back}
      />
      <header
        data-slot="record-header"
        className={cn('ds-record-header', className)}
      >
        <RecordHero media={media} title={title} status={status} meta={meta} />
        {actions && actions.length > 0 ? (
          <PageHeader.Actions actions={actions} />
        ) : null}
      </header>
      <SectionRowSlot />
    </>
  )
}

function Content({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="record-content"
      className={cn('ds-record-content', className)}
      {...props}
    />
  )
}

export {
  Root as RecordDetailRoot,
  Header as RecordDetailHeader,
  QuickActions as RecordDetailQuickActions,
  RecordTabs as RecordDetailTabs,
  Content as RecordDetailContent,
}

export const RecordDetail = {
  Root,
  Header,
  QuickActions,
  Tabs: RecordTabs,
  Content,
}

export type { RecordStatus }
