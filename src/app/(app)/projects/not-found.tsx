import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function ProjectNotFound() {
  return <ProjectsResourceNotFound resource="project" backHref="/projects" />
}
