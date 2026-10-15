'use client'

import { useRouter } from 'next/navigation'

import { ProjectsCommandMenu } from '@/design-system/overlays/projects-command-menu'
import type { CreateAction } from '@/lib/auth/create-actions'

export function TopbarSearch({
  navigation,
  quickActions,
}: {
  navigation: Array<{ title: string; href: string }>
  quickActions: CreateAction[]
}) {
  const router = useRouter()
  const items = [
    ...navigation.map((item) => ({
      group: 'Navigation',
      title: item.title,
      href: item.href,
      keywords: [item.title.toLowerCase()],
    })),
    ...quickActions.map((action) => ({
      group: 'Actions',
      title: `New ${action.label.toLowerCase()}`,
      href: action.href,
      keywords: ['create', 'add', 'new', action.label.toLowerCase()],
    })),
  ]

  return (
    <ProjectsCommandMenu
      items={items}
      onNavigate={(href) => router.push(href)}
    />
  )
}
