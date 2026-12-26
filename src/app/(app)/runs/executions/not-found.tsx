import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function ExecutionNotFound() {
  return <ProjectsResourceNotFound resource="execution" backHref="/runs" />
}
