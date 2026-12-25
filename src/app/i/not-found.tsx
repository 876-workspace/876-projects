import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function PublicIssueNotFound() {
  return <ProjectsResourceNotFound resource="public" variant="public" />
}
