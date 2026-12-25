import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function GoalNotFound() {
  return <ProjectsResourceNotFound resource="goal" backHref="/goals" />
}
