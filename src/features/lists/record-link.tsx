'use client'

import { createContext, use, useCallback, type ReactNode } from 'react'

import { useRecordCollectionParams } from '@/components/ui/lib/collection-state'
import { useResourceViewContext } from '@/design-system/views'
import { recordInListHref } from '@/features/records/record-collection'

import { useListContext } from './list-context'

type LinkTo = (href: string) => string

const RecordLinkContext = createContext<LinkTo | null>(null)

const asIs: LinkTo = (href) => href

/** A row's link as its list opens it. */
export const useRecordLink = (): LinkTo => use(RecordLinkContext) ?? asIs

/**
 * Links to records under `basePath` carry the list they were opened from, so a
 * record's page can step through it. Other links are left as they are.
 */
export function RecordLinks({
  basePath,
  children,
}: {
  basePath: string
  children: ReactNode
}) {
  const { scope } = useListContext()
  const view = useResourceViewContext()
  const params = useRecordCollectionParams(basePath, view.apiView)
  const linkTo = useCallback<LinkTo>(
    (href) =>
      href.startsWith(`${basePath}/`)
        ? recordInListHref(href, basePath, { params, scope })
        : href,
    [basePath, params, scope]
  )
  return <RecordLinkContext value={linkTo}>{children}</RecordLinkContext>
}
