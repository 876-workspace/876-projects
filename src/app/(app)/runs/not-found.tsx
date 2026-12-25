import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function RunNotFound() {
  return <ProjectsResourceNotFound resource="run" backHref="/runs" />
}
