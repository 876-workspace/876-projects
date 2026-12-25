import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import { myWorkSchema, type RequestOptions } from '../types.js'

export function createMyWorkResource(runtime: Runtime) {
  return {
    retrieve(
      organizationId: string,
      userId: string,
      options: RequestOptions & { subject?: string } = {}
    ) {
      const search = new URLSearchParams()
      search.set('userId', userId)
      if (options.subject) search.set('subject', options.subject)
      return request(
        runtime,
        {
          method: 'GET',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/my-work?${search.toString()}`,
          signal: options.signal,
        },
        myWorkSchema
      )
    },
  }
}
