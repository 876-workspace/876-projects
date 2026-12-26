import { ProjectsResourceNotFound } from '@/lib/not-found/projects-resource-not-found'

export default function UserNotFound() {
  return <ProjectsResourceNotFound resource="user" backHref="/settings/users" />
}
