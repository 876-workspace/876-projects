import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function IssueNotFound() {
  return <ProjectsResourceNotFound resource="issue" backHref="/issues" />
}
