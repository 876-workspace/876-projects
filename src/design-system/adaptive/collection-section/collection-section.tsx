'use client'

import { useId, type ReactNode } from 'react'
import { RecordCollectionLink as Link } from '@/components/ui/views/record-collection-navigation'
import { MoreHorizontalIcon, Plus } from '@/components/ui/icons'
import { Button } from '@/design-system/primitives/button'
import { ActionMenu } from '../actions/action-menu'
import type { PageAction } from '../actions/types'
import { OverlaySkeleton } from '../overlay/overlay'
import {
  Empty,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EmptyDescription,
} from '../states/empty'

function AddButton({
  label,
  onAdd,
  compactLabel = false,
}: {
  label: string
  onAdd: () => void
  compactLabel?: boolean
}) {
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="shrink-0 whitespace-nowrap"
      aria-label={label}
      onClick={onAdd}
    >
      <Plus aria-hidden="true" />
      {compactLabel ? (
        <>
          <span className="sm:hidden">Add</span>
          <span className="hidden sm:inline">{label}</span>
        </>
      ) : (
        label
      )}
    </Button>
  )
}

export function CollectionEmpty({
  title,
  description,
  icon,
  addLabel,
  onAdd,
}: {
  title: ReactNode
  description?: ReactNode
  icon: ReactNode
  addLabel: string
  onAdd?: () => void
}) {
  return (
    <Empty
      className="border-line rounded-lg border border-dashed px-4 py-10"
      data-slot="collection-empty"
    >
      <EmptyHeader>
        <EmptyMedia variant="icon" aria-hidden="true">
          {icon}
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {onAdd && <AddButton label={addLabel} onAdd={onAdd} />}
    </Empty>
  )
}

export interface CollectionRowProps {
  icon?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  meta?: ReactNode
  badge?: ReactNode
  actions?: readonly PageAction[]
  href?: string
}

export function CollectionRow({
  icon,
  title,
  subtitle,
  meta,
  badge,
  actions,
  href,
}: CollectionRowProps) {
  const id = useId()
  const content = (
    <>
      {icon && (
        <span className="shrink-0" aria-hidden="true">
          {icon}
        </span>
      )}
      <div className="min-w-0 flex-1 wrap-break-word">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-body min-w-0 font-medium wrap-break-word">
            {title}
          </span>
          {badge}
        </div>
        {subtitle && <div className="text-small text-fg-muted">{subtitle}</div>}
        {meta && <div className="text-caption text-fg-muted">{meta}</div>}
      </div>
    </>
  )
  const contentClass = 'flex min-w-0 flex-1 items-start gap-3'
  return (
    <div data-slot="collection-row" className="flex items-start gap-2 p-4">
      {href ? (
        <Link className={contentClass} href={href}>
          {content}
        </Link>
      ) : (
        <div className={contentClass}>{content}</div>
      )}
      {actions?.length ? (
        <ActionMenu
          id={`collection-row-${id}`}
          actions={actions}
          label={
            typeof title === 'string' ? `Actions for ${title}` : 'More actions'
          }
          triggerClassName="ds-overlay-close shrink-0"
        >
          <MoreHorizontalIcon aria-hidden="true" className="size-4" />
        </ActionMenu>
      ) : null}
    </div>
  )
}

export interface CollectionSectionProps<T> {
  title: ReactNode
  items: readonly T[]
  renderRow: (item: T, index: number) => ReactNode
  emptyTitle: ReactNode
  emptyDescription?: ReactNode
  emptyIcon: ReactNode
  addLabel: string
  onAdd?: () => void
  readOnly?: boolean
  loading?: boolean
  error?: string | null
  onRetry?: () => void
  /** A small control under the heading, such as a status filter. */
  controls?: ReactNode
}

export function CollectionSection<T>({
  title,
  items,
  renderRow,
  emptyTitle,
  emptyDescription,
  emptyIcon,
  addLabel,
  onAdd,
  readOnly,
  loading,
  error,
  onRetry,
  controls,
}: CollectionSectionProps<T>) {
  const headingId = useId()
  const add = readOnly ? undefined : onAdd
  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-body font-semibold">
          {title}{' '}
          {items.length > 0 && (
            <span className="text-fg-muted font-normal">{items.length}</span>
          )}
        </h2>
        {items.length > 0 && add && (
          <AddButton label={addLabel} onAdd={add} compactLabel />
        )}
      </div>
      {controls}
      {loading ? (
        <div className="ds-card p-4">
          <OverlaySkeleton />
        </div>
      ) : error ? (
        <div className="ds-card space-y-3 p-4" role="alert">
          <p className="text-small text-fg-muted">{error}</p>
          {onRetry && (
            <Button type="button" variant="outline" onClick={onRetry}>
              Retry
            </Button>
          )}
        </div>
      ) : items.length === 0 ? (
        <CollectionEmpty
          title={emptyTitle}
          description={emptyDescription}
          icon={emptyIcon}
          addLabel={addLabel}
          onAdd={add}
        />
      ) : (
        <div className="ds-card divide-y" data-slot="collection-list">
          {items.map(renderRow)}
        </div>
      )}
    </section>
  )
}
