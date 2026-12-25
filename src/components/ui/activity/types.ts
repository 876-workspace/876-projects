import type { AppErrorValue } from '../components/app-error'

export const ACTIVITY_ICON_KEYS = [
  'created',
  'updated',
  'sent',
  'delivered',
  'viewed',
  'payment',
  'refund',
  'completed',
  'failed',
  'warning',
  'reminder',
  'plan',
  'upgrade',
  'downgrade',
  'price',
  'limit',
  'member',
  'member_removed',
  'sign_in',
  'sign_out',
  'security',
  'key',
  'storage',
  'settings',
  'organization',
  'image',
  'stock',
  'archived',
  'restored',
  'deleted',
  'suspended',
  'converted',
  'comment',
  'schedule',
  'system',
] as const
export type ActivityIconKey = (typeof ACTIVITY_ICON_KEYS)[number]

export const ACTIVITY_TONES = [
  'info',
  'success',
  'warning',
  'danger',
  'neutral',
] as const
export type ActivityTone = (typeof ACTIVITY_TONES)[number]

export type ActivityResource = {
  noun: string // 'invoice' — used when reference and label are missing
  reference?: string | null // 'INV-0048'
  label?: string | null // 'Kingston Print Works'
  href?: string | null // null when the viewer cannot open it
  deleted?: boolean
}
export type ActivityText =
  string | { resource: ActivityResource } | { strong: string }
/** The harness mark drawn beside an agent named in an entry. */
export type ActivityMark = {
  iconKey: string | null
  name: string
}
export type ActivityChange = {
  label: string // 'Selling price'
  before: string | null // already formatted by the app
  after: string | null
  masked?: boolean // renders "changed"
  long?: boolean // long text: renders "changed" with a way to read both values
}
export type ActivityStatus =
  'completed' | 'failed' | 'running' | 'pending' | 'skipped'
export type ActivityEntry = {
  id: string
  occurredAt: number // Unix seconds
  icon: ActivityIconKey
  tone: ActivityTone
  actor?: string // 'Raheem McDonald'; starts the meta line, never the headline
  actorMark?: ActivityMark // drawn beside `actor`
  sentence: ActivityText[] // the headline: 'Invoice sent', 'Plan changed'
  detail?: ActivityText[] // muted line: ['JMD $75,000.00', ' · ', 'Email']
  change?: ActivityChange // one value change shown inline: Free → Professional
  changes?: ActivityChange[] // several: rendered as a borderless list
  facts?: string[] // provisioning defaults and similar plain facts, in a bordered box
  status?: ActivityStatus // execution variant
  statusLabel?: string // 'Completed', 'Jamaica'
  children?: ActivityEntry[] // same request and actor (D04)
}
export type ActivityVariant = 'detailed' | 'compact' | 'execution'
export type ActivityTimelineProps = {
  entries: readonly ActivityEntry[]
  variant?: ActivityVariant // default 'detailed'
  groupByDay?: boolean // default true for detailed, false otherwise
  state?: 'ready' | 'loading' | 'empty' | 'error'
  emptyMessage?: string // default 'No activity yet'; the empty state's title
  emptyDescription?: string // default 'Changes will appear here as they happen.'; not shown when compact
  error?: AppErrorValue
  stickyDayHeadings?: boolean // default false; headings stay at the top of the scroll area
  hasMore?: boolean
  nextHref?: string // server-paginated pages
  onLoadMore?: () => Promise<void> // client-paginated pages
  now?: number // milliseconds, for tests and previews; defaults to the client's clock after hydration
  'aria-label'?: string // default 'Activity'
}

export type ActivityViewTab = {
  key: string
  label: string
  href: string
  active: boolean
}
export type ActivityFilterOption = {
  value: string
  label: string
}
