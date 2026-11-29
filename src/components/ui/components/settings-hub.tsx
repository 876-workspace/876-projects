import type { ReactElement } from 'react'
import Link from 'next/link'

import { Badge } from './badge.js'
import { IconTile } from '@/design-system/primitives/icon-tile'
import type { Tone } from '@/design-system/primitives/tone'
import {
  Activity,
  AdjustmentsHorizontalIcon,
  ChevronRightIcon,
  CircleStackIcon,
  Cog6ToothIcon,
  CreditCardIcon,
  DocumentDuplicateIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  GlobeAltIcon,
  KeyIcon,
  ReceiptPercentIcon,
  RectangleStackIcon,
  ShieldCheckIcon,
  TagIcon,
  UserIcon,
  UsersIcon,
  ArrowTrendingUpIcon,
} from '../icons.js'

export const SETTINGS_HUB_ICON_KEYS = [
  'access',
  'automation',
  'banking',
  'categories',
  'compliance',
  'currencies',
  'documents',
  'email',
  'integrations',
  'items',
  'members',
  'payments',
  'preferences',
  'priorities',
  'roles',
  'statuses',
  'taxes',
  'teams',
  'templates',
] as const

export type SettingsHubIconKey = (typeof SETTINGS_HUB_ICON_KEYS)[number]

export type SettingsAvailability = 'available' | 'planned'

export type SettingsHubItem = {
  label: string
  /** Icon keys remain serializable across the RSC boundary. */
  icon: SettingsHubIconKey
  availability: SettingsAvailability
  href?: string
  /** Search aliases. Plain strings so the item stays serializable. */
  keywords?: string[]
}

export type SettingsHubGroup = { label: string; items: SettingsHubItem[] }

const SETTINGS_ITEM_CONFIG = {
  teams: { icon: UsersIcon, tone: 'blue' },
  categories: { icon: TagIcon, tone: 'green' },
  priorities: { icon: ArrowTrendingUpIcon, tone: 'amber' },
  statuses: { icon: AdjustmentsHorizontalIcon, tone: 'teal' },
  automation: { icon: Activity, tone: 'violet' },
  email: { icon: EnvelopeIcon, tone: 'pink' },
  members: { icon: UserIcon, tone: 'blue' },
  preferences: { icon: Cog6ToothIcon, tone: 'slate' },
  access: { icon: KeyIcon, tone: 'violet' },
  banking: { icon: CreditCardIcon, tone: 'green' },
  compliance: { icon: ShieldCheckIcon, tone: 'blue' },
  currencies: { icon: GlobeAltIcon, tone: 'green' },
  documents: { icon: DocumentTextIcon, tone: 'amber' },
  integrations: { icon: CircleStackIcon, tone: 'teal' },
  items: { icon: RectangleStackIcon, tone: 'amber' },
  payments: { icon: CreditCardIcon, tone: 'teal' },
  roles: { icon: KeyIcon, tone: 'violet' },
  taxes: { icon: ReceiptPercentIcon, tone: 'pink' },
  templates: { icon: DocumentDuplicateIcon, tone: 'slate' },
} satisfies Record<SettingsHubIconKey, { icon: typeof UsersIcon; tone: Tone }>

export function SettingsHub({
  groups,
}: {
  groups: SettingsHubGroup[]
}): ReactElement {
  return (
    <div className="columns-1 sm:columns-2 lg:columns-3">
      {groups.map((group, index) => (
        <SettingsHubGroupCard key={`${group.label}-${index}`} group={group} />
      ))}
    </div>
  )
}

export function SettingsHubGroupCard({
  group,
}: {
  group: SettingsHubGroup
}): ReactElement {
  return (
    <section className="ds-card mb-6 flex break-inside-avoid flex-col overflow-hidden">
      <div className="border-divider border-b px-5 py-3.5">
        <h2 className="text-fg-muted text-small font-medium">
          {group.label}
        </h2>
      </div>
      <ul className="divide-divider divide-y">
        {group.items.map((item, index) => {
          const config = SETTINGS_ITEM_CONFIG[item.icon]
          const Icon = config.icon
          const isAvailable =
            item.availability === 'available' && Boolean(item.href)

          const content = (
            <>
              <IconTile variant="solid" size="md" tone={config.tone}>
                <Icon aria-hidden="true" />
              </IconTile>
              <span className="text-fg text-body font-medium">
                {item.label}
              </span>
              {isAvailable ? (
                <ChevronRightIcon className="text-fg-faint group-hover:text-fg ml-auto size-4 shrink-0 transition-colors" />
              ) : (
                <Badge tone="neutral" className="ml-auto">
                  Planned
                </Badge>
              )}
            </>
          )

          return (
            <li key={`${item.label}-${index}`}>
              {isAvailable ? (
                <Link
                  href={item.href!}
                  className="group hover:bg-hover flex items-center gap-3.5 px-5 py-3.5 transition-colors"
                >
                  {content}
                </Link>
              ) : (
                <div className="flex items-center gap-3.5 px-5 py-3.5 opacity-70">
                  {content}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
