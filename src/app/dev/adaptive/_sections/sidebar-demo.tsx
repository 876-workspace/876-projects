'use client'

import { Sidebar } from '@/components/shell/sidebar'
import { SidebarProvider } from '@/components/ui/components/sidebar'
import type { NavGroupDefinition } from '@876/projects/shared/core/access/index'

const NAVIGATION: NavGroupDefinition[] = [
  {
    key: 'primary',
    entries: [
      { key: 'dashboard', title: 'Home', href: '/', icon: 'dashboard' },
      { key: 'my-work', title: 'My Work', href: '/my-work', icon: 'my-work' },
    ],
  },
  {
    key: 'work',
    label: 'Work',
    entries: [
      {
        key: 'projects',
        title: 'Projects',
        href: '/projects',
        icon: 'projects',
      },
      { key: 'issues', title: 'Issues', href: '/issues', icon: 'issues' },
      { key: 'goals', title: 'Goals', href: '/goals', icon: 'goals' },
      { key: 'cycles', title: 'Cycles', href: '/cycles', icon: 'cycles' },
    ],
  },
]

const ORG = { id: 'gallery', name: 'Northern Region', slug: 'northern' }

/**
 * The desktop sidebar, expanded and collapsed, with fixture destinations. It
 * needs no session, so the look and the resize handle can be checked here.
 */
export function SidebarDemo() {
  return (
    <div
      data-testid="gallery-sidebar"
      className="hidden flex-wrap gap-6 md:flex"
    >
      {[true, false].map((open) => (
        <SidebarProvider
          key={String(open)}
          defaultOpen={open}
          className="h-[560px] min-h-0 w-auto overflow-hidden"
        >
          <Sidebar
            navigation={NAVIGATION}
            user={{
              name: 'Rhea Grant',
              email: 'rhea@example.com',
              avatar: null,
            }}
            currentOrg={ORG}
            orgs={[ORG]}
            uiFeatures={{
              searchBar: false,
              themeSwitcher: true,
              globalAdd: false,
              appSwitcher: false,
              orgSwitcher: false,
            }}
            triageCount={3}
            searchNavigation={[]}
            createActions={[]}
          />
        </SidebarProvider>
      ))}
    </div>
  )
}
