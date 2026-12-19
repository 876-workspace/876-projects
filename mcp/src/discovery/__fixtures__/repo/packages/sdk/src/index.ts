import { Http } from './http.js'
import { IssuesResource } from './resources/issues.js'
import { createProjectsResource } from './resources/projects.js'

export class AcmeClient {
  readonly issues: IssuesResource
  readonly projects: ReturnType<typeof createProjectsResource>
  readonly baseUrl: string

  constructor(options: { baseUrl: string }) {
    this.baseUrl = options.baseUrl
    const http = new Http(options.baseUrl)
    this.issues = new IssuesResource(http)
    this.projects = createProjectsResource(http)
  }
}

export * from './types.js'
