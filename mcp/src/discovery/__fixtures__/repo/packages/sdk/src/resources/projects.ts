import type { Http } from '../http.js'
import type { CreateProjectInput, Project } from '../types.js'

export function createProjectsResource(http: Http) {
  return {
    create(input: CreateProjectInput): Promise<Project> {
      return http.send({ method: 'POST', path: '/v1/projects', body: input })
    },
    archive(projectId: string): Promise<void> {
      return http.send({
        method: 'POST',
        path: `/v1/projects/${projectId}/archive-all`,
      })
    },
  }
}
