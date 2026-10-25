'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  AdjustmentsHorizontalIcon,
  ArrowTrendingUpIcon,
  Cog6ToothIcon,
  DocumentDuplicateIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  KeyIcon,
  LinkIcon,
  SparklesIcon,
  TagIcon,
  UserIcon,
  UsersIcon,
  type IconComponent,
} from '@/components/ui/icons'

import type { SettingsNavGroup } from '../_lib/settings-nav.js'

const ICONS: Record<string, IconComponent> = {
  access: KeyIcon,
  automation: SparklesIcon,
  categories: TagIcon,
  documents: DocumentTextIcon,
  email: EnvelopeIcon,
  integrations: LinkIcon,
  members: UserIcon,
  preferences: Cog6ToothIcon,
  priorities: ArrowTrendingUpIcon,
  statuses: AdjustmentsHorizontalIcon,
  teams: UsersIcon,
  templates: DocumentDuplicateIcon,
}

function isActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`)
}

/**
 * Projects settings local navigation: grouped monochrome links with a
 * charcoal active row. Planned destinations render as disabled text. Groups
 * arrive pre-filtered from the server and are rendered as received.
 */
export function SettingsNav({ groups }: { groups: SettingsNavGroup[] }) {
  const pathname = usePathname()

  return (
    <nav aria-label="Settings" className="flex min-w-0 flex-col gap-5">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="text-fg-muted text-caption px-2 font-medium tracking-wide">
            {group.label}
          </p>
          <ul className="projects-no-scrollbar mt-1.5 flex flex-row gap-1 overflow-x-auto md:flex-col md:overflow-visible">
            {group.items.map((item) => {
              const Icon = ICONS[item.icon] ?? Cog6ToothIcon
              if (item.availability !== 'available' || !item.href) {
                return (
                  <li key={item.label} className="shrink-0 md:shrink">
                    <span
                      aria-disabled="true"
                      title="Planned"
                      className="text-fg-subtle text-small flex h-8 cursor-not-allowed items-center gap-2 rounded-lg px-2 whitespace-nowrap md:w-full"
                    >
                      <Icon aria-hidden="true" className="size-4 shrink-0" />
                      {item.label}
                    </span>
                  </li>
                )
              }
              const active = isActive(pathname, item.href)
              return (
                <li key={item.label} className="shrink-0 md:shrink">
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={
                      active
                        ? 'bg-primary text-primary-fg text-small flex h-8 items-center gap-2 rounded-lg px-2 font-medium whitespace-nowrap md:w-full'
                        : 'text-fg-muted hover:bg-surface-2 hover:text-fg focus-visible:outline-info text-small flex h-8 items-center gap-2 rounded-lg px-2 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 md:w-full'
                    }
                  >
                    <Icon aria-hidden="true" className="size-4 shrink-0" />
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )
}
