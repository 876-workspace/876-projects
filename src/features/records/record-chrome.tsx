'use client'

import type { ComponentProps, ReactNode } from 'react'
import { useSelectedLayoutSegments } from 'next/navigation'

import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import { Page } from '@/design-system/layout/page'

import { isRecordTab, type RecordKind } from './record-segments'

/**
 * A record layout's frame. The header and tab bar stay mounted while the tabs
 * change under them; a form or a nested record under the same layout draws
 * itself alone.
 */
export function RecordChrome({
  kind,
  header,
  children,
  ...props
}: Omit<ComponentProps<typeof RecordDetail.Root>, 'children'> & {
  kind: RecordKind
  /** The record's header and tab bar, built by the layout. */
  header: ReactNode
  children: ReactNode
}) {
  const shown = isRecordTab(kind, useSelectedLayoutSegments())
  if (!shown) return children
  return (
    <Page>
      <RecordDetail.Root {...props}>
        {header}
        <RecordDetail.Content>{children}</RecordDetail.Content>
      </RecordDetail.Root>
    </Page>
  )
}
