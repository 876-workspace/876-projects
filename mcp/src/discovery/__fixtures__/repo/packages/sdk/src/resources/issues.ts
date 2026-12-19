import type { Http } from '../http.js'
import type { Issue, ListIssuesParams } from '../types.js'

export class IssuesResource {
  constructor(private readonly http: Http) {}

  /** Lists issues. */
  list(params?: ListIssuesParams): Promise<Issue[]> {
    return this.http.request('GET', '/v1/issues', params)
  }

  retrieve(issueId: string): Promise<Issue> {
    return this.http.request('GET', `/v1/issues/${issueId}`)
  }

  close(issueId: string, reason = 'done'): Promise<Issue> {
    return this.http.request('POST', `/v1/issues/${issueId}/close`, { reason })
  }

  private cacheKey(issueId: string) {
    return issueId
  }
}
