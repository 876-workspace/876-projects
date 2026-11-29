'use client'

import { useSyncExternalStore } from 'react'

import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

function greetingFor(hour: number): string {
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

// The greeting and date belong to the viewer's clock, not the server's
// (UTC in production). The server renders a neutral heading; hydration then
// switches to the local time of day without a mismatch.
const subscribe = () => () => {}
function localMoment(): string {
  const now = new Date()
  const date = now.toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })
  return `${now.getHours()}|${date}`
}

export function HomeHeader({
  userName,
  orgName,
}: {
  userName: string
  orgName: string
}) {
  const moment = useSyncExternalStore(subscribe, localMoment, () => null)
  const firstName = userName.split(' ')[0]
  const [hour, date] = moment ? moment.split('|') : [null, null]
  const opener = hour === null ? 'Welcome back' : greetingFor(Number(hour))

  return (
    <ProjectsPageHeader
      title={firstName ? `${opener}, ${firstName}` : opener}
      description={date ? `${date} · ${orgName}` : orgName}
      phoneCollapse="off"
    />
  )
}
