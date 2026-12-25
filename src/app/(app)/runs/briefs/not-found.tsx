import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function BriefNotFound() {
  return <ProjectsResourceNotFound resource="brief" backHref="/runs" />
}
