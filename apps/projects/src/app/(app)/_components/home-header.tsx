import { ProjectsPageHeader } from '@/design-system/layout/projects-page-header'

function greetingFor(date: Date): string {
  const hour = date.getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

export function HomeHeader({
  userName,
  today,
  orgName,
}: {
  userName: string
  today: string
  orgName: string
}) {
  const firstName = userName.split(' ')[0]
  const greeting = firstName
    ? `${greetingFor(new Date())}, ${firstName}`
    : greetingFor(new Date())

  return (
    <div className="mb-5">
      <ProjectsPageHeader
        title={greeting}
        description={`${today} · ${orgName}`}
      />
    </div>
  )
}
