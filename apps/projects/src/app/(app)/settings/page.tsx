import Link from 'next/link'

import { requireAppPermission } from '@/lib/auth/require-projects-context'
import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'
import { ProjectsCard } from '@/design-system/primitives/projects-card'
import { ProjectsSectionHeading } from '@/design-system/primitives/projects-section-heading'
import { StatusDot } from '@/design-system/data/status-dot'
import { SETTINGS_GROUPS } from './_lib/settings-nav'

export const metadata = { title: 'Settings' }

export default async function SettingsPage() {
  await requireAppPermission('settings.view')

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ProjectsPageHeader
        title="Settings"
        description="Workspace configuration for Projects."
      />
      {SETTINGS_GROUPS.map((group) => (
        <ProjectsCard key={group.label}>
          <ProjectsSectionHeading
            title={group.label}
            id={`settings-${group.label}`}
          />
          <ul className="divide-line divide-y">
            {group.items.map((item) =>
              item.availability === 'available' && item.href ? (
                <li key={item.label}>
                  <Link
                    href={item.href}
                    className="focus-visible:outline-info group flex items-center justify-between gap-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <span className="text-fg text-[13px] font-medium group-hover:underline">
                      {item.label}
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-fg-subtle text-[13px]"
                    >
                      →
                    </span>
                  </Link>
                </li>
              ) : (
                <li
                  key={item.label}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <span className="text-fg-subtle text-[13px]">
                    {item.label}
                  </span>
                  <StatusDot tone="neutral">Planned</StatusDot>
                </li>
              )
            )}
          </ul>
        </ProjectsCard>
      ))}
    </div>
  )
}
