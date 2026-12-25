import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function TeamNotFound() {
  return <ProjectsResourceNotFound resource="team" backHref="/settings/teams" />
}
