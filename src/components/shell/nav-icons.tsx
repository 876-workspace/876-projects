import { createElement } from 'react'
import type { IconComponent } from '@/components/ui/icons'
import {
  AdjustmentsHorizontalIcon,
  ArrowDownFromLine,
  ArrowPathIcon,
  ArrowTrendingUpIcon,
  Bell,
  Building2,
  CalendarDaysIcon,
  ChartBarIcon,
  Clock,
  DocumentDuplicateIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  ExclamationCircleIcon,
  Flag,
  Folder,
  Home,
  InboxIcon,
  KeyIcon,
  LinkIcon,
  RectangleStackIcon,
  Settings,
  SparklesIcon,
  Squares2X2Icon,
  TagIcon,
  UserIcon,
  Users,
  UsersIcon,
} from '@/components/ui/icons'

import { DestinationIcon } from '@/design-system/navigation/destination-icon'
import { destinationFor } from '@/design-system/navigation/destinations'

/**
 * Resolves serializable navigation and settings icon keys here, rather than
 * putting icon components in server-owned registries.
 */
export const NAV_ICONS: Record<string, IconComponent> = {
  dashboard: Home,
  projects: Folder,
  initiatives: Flag,
  goals: RectangleStackIcon,
  cycles: ArrowPathIcon,
  calendar: CalendarDaysIcon,
  'my-work': InboxIcon,
  time: Clock,
  delivery: RectangleStackIcon,
  reports: ChartBarIcon,
  issues: ExclamationCircleIcon,
  board: RectangleStackIcon,
  labels: TagIcon,
  teams: Building2,
  members: Users,
  forms: DocumentTextIcon,
  settings: Settings,
  triage: ArrowDownFromLine,
  notifications: Bell,
  install: ArrowDownFromLine,
  apps: Squares2X2Icon,

  // Settings navigation icon keys
  access: KeyIcon,
  automation: SparklesIcon,
  categories: TagIcon,
  documents: DocumentTextIcon,
  email: EnvelopeIcon,
  integrations: LinkIcon,
  preferences: Settings,
  priorities: ArrowTrendingUpIcon,
  statuses: AdjustmentsHorizontalIcon,
  templates: DocumentDuplicateIcon,
  'settings-teams': UsersIcon,
  'settings-members': UserIcon,
}

export function resolveNavIcon(key: string): IconComponent {
  return NAV_ICONS[key] ?? Settings
}

export function NavIcon({
  icon,
  className,
}: {
  icon: string
  className?: string
}) {
  return createElement(resolveNavIcon(icon), {
    'aria-hidden': 'true',
    className,
  })
}

/**
 * A destination's solid tone tile (Console D05): tone and glyph resolve from
 * `DESTINATIONS`; an unlisted key keeps `fallbackIcon` on slate.
 */
export function DestinationTile({
  destination,
  fallbackIcon,
  className,
}: {
  destination: string
  fallbackIcon?: string
  className?: string
}) {
  const { icon, tone } = destinationFor(destination, fallbackIcon)
  return (
    <DestinationIcon tone={tone} className={className}>
      <NavIcon icon={icon} />
    </DestinationIcon>
  )
}
