'use client'

import { useCallback } from 'react'
import { useSearchParams } from 'next/navigation'

import {
  Activity,
  BriefcaseIcon,
  CalendarDaysIcon,
  ChatBubbleLeftIcon,
  CheckCircleIcon,
  ClipboardDocumentListIcon,
  ClockIcon,
  CodeBracketIcon,
  Cog6ToothIcon,
  DocumentTextIcon,
  FolderIcon,
  InformationCircleIcon,
  ListBulletIcon,
  PlayCircleIcon,
  ReceiptPercentIcon,
  ShieldCheckIcon,
  Squares2X2Icon,
  SquaresPlusIcon,
  UsersIcon,
  type IconComponent,
} from '@/components/ui/icons'
import { RecordTabBar } from '@/design-system/adaptive/record-detail/record-tab-bar'

/** A server layout names a tab's icon; a component can't cross to the client. */
const ICONS = {
  overview: Squares2X2Icon,
  work: ClipboardDocumentListIcon,
  plans: CalendarDaysIcon,
  context: InformationCircleIcon,
  runs: PlayCircleIcon,
  decisions: CheckCircleIcon,
  verification: ShieldCheckIcon,
  files: FolderIcon,
  docs: DocumentTextIcon,
  glossary: ListBulletIcon,
  discussion: ChatBubbleLeftIcon,
  activity: Activity,
  time: ClockIcon,
  clients: UsersIcon,
  customers: BriefcaseIcon,
  finance: ReceiptPercentIcon,
  code: CodeBracketIcon,
  settings: Cog6ToothIcon,
  software: SquaresPlusIcon,
  module: FolderIcon,
} satisfies Record<string, IconComponent>

export type RecordSectionIcon = keyof typeof ICONS

export type RecordSectionTab = {
  label: string
  href: string
  icon: RecordSectionIcon
  exact?: boolean
  hideUnlessActive?: boolean
}

/** Past this many tabs, the rest go under More. */
export const MAX_RECORD_TABS = 6

/**
 * A record's tab bar. Each tab keeps the `c_` parameters, which say what list
 * the record was opened from, so the way back and next survive a tab change.
 */
export function RecordSectionTabs({
  tabs,
  label,
  activeHref,
}: {
  tabs: readonly RecordSectionTab[]
  label: string
  activeHref?: string
}) {
  const search = useSearchParams()
  const context = new URLSearchParams(
    [...(search ?? [])].filter(([key]) => key.startsWith('c_'))
  ).toString()
  const linkHref = useCallback(
    (href: string) => {
      if (!context) return href
      const [path, hash] = href.split('#')
      const joined = `${path}${path!.includes('?') ? '&' : '?'}${context}`
      return hash ? `${joined}#${hash}` : joined
    },
    [context]
  )
  return (
    <RecordTabBar
      label={label}
      activeHref={activeHref}
      linkHref={linkHref}
      tabs={tabs.map(({ icon, ...tab }, index) => ({
        ...tab,
        icon: ICONS[icon],
        overflow: index >= MAX_RECORD_TABS,
      }))}
    />
  )
}
