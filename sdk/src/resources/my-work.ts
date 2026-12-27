import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  myWorkScheduleSchema,
  myWorkSchema,
  type RequestOptions,
} from '../types.js'

type MyWorkReadOptions = RequestOptions & { subject?: string }

export function createMyWorkResource(runtime: Runtime) {
  function path(
    organizationId: string,
    suffix: string,
    userId: string,
    options: MyWorkReadOptions
  ) {
    const search = new URLSearchParams()
    search.set('userId', userId)
    if (options.subject) search.set('subject', options.subject)
    return `/v1/organizations/${encodeURIComponent(organizationId)}/my-work${suffix}?${search.toString()}`
  }

  return {
    /** Everything Projects holds itself: it waits for no other service. */
    retrieve(
      organizationId: string,
      userId: string,
      options: MyWorkReadOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: path(organizationId, '', userId, options),
          signal: options.signal,
        },
        myWorkSchema
      )
    },
    /** Events, due reminders and the agenda, which come from Work. */
    retrieveSchedule(
      organizationId: string,
      userId: string,
      options: MyWorkReadOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: path(organizationId, '/schedule', userId, options),
          signal: options.signal,
        },
        myWorkScheduleSchema
      )
    },
  }
}
