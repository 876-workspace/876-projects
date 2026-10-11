'use client'

import { useRouter } from 'next/navigation'

import { ProjectsCommandMenu } from '@/design-system/overlays/projects-command-menu'

const QUICK_ACTIONS = [
  {
    group: 'Actions',
    title: 'New issue',
    href: '/issues/new',
    keywords: ['create', 'add', 'issue', 'new'],
  },
  {
    group: 'Actions',
    title: 'New project',
    href: '/projects/new',
    keywords: ['create', 'add', 'project', 'new'],
  },
]

export function TopbarSearch({
  navigation,
}: {
  navigation: Array<{ title: string; href: string }>
}) {
  const router = useRouter()
  const items = [
    ...navigation.map((item) => ({
      group: 'Navigation',
      title: item.title,
      href: item.href,
      keywords: [item.title.toLowerCase()],
    })),
    ...QUICK_ACTIONS,
  ]

  return (
    <ProjectsCommandMenu
      items={items}
      onNavigate={(href) => router.push(href)}
    />
  )
}
