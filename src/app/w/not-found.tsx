import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function PublicWorkspaceNotFound() {
  return <ProjectsResourceNotFound resource="public" variant="public" />
}
