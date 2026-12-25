import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function CycleNotFound() {
  return <ProjectsResourceNotFound resource="cycle" backHref="/cycles" />
}
