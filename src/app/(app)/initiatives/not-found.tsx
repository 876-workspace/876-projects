import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function InitiativeNotFound() {
  return (
    <ProjectsResourceNotFound resource="initiative" backHref="/initiatives" />
  )
}
