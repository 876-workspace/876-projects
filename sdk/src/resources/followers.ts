import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  followerListSchema,
  followerSchema,
  subscriptionSchema,
  type SubscriptionSubject,
  unfollowResultSchema,
  type FollowInput,
  type ListFollowersQuery,
  type ActorRequestOptions,
  type RequestOptions,
  type UnfollowInput,
} from '../types.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/followers`
}

function toQueryString(params: ListFollowersQuery): string {
  const search = new URLSearchParams()
  search.set('subjectType', params.subjectType)
  search.set('subjectId', params.subjectId)
  if (params.userId) search.set('userId', params.userId)
  if (typeof params.limit === 'number') search.set('limit', String(params.limit))
  if (params.startingAfter) search.set('starting_after', params.startingAfter)
  return `?${search.toString()}`
}

function toUnfollowQueryString(params: UnfollowInput): string {
  const search = new URLSearchParams()
  search.set('subjectType', params.subjectType)
  search.set('subjectId', params.subjectId)
  search.set('userId', params.userId)
  return `?${search.toString()}`
}

function actorHeaders(options: ActorRequestOptions) {
  return options.actorUserId
    ? { 'x-actor-user-id': options.actorUserId }
    : undefined
}

function subjectQuery(subject: SubscriptionSubject): string {
  const search = new URLSearchParams()
  search.set('subjectType', subject.subjectType)
  search.set('subjectId', subject.subjectId)
  return `?${search.toString()}`
}

export function createFollowersResource(runtime: Runtime) {
  return {
    list(
      organizationId: string,
      query: ListFollowersQuery & RequestOptions
    ) {
      const { signal, ...params } = query
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}${toQueryString(params)}`,
          signal,
        },
        followerListSchema
      )
    },
    follow(
      organizationId: string,
      input: FollowInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          signal: options.signal,
        },
        followerSchema
      )
    },
    /** The acting user's subscription to an Issue or Project. */
    subscription(
      organizationId: string,
      subject: SubscriptionSubject,
      options: ActorRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/subscription${subjectQuery(subject)}`,
          signal: options.signal,
          headers: actorHeaders(options),
        },
        subscriptionSchema
      )
    },
    /** Subscribes the acting user; clears an earlier explicit opt-out. */
    subscribe(
      organizationId: string,
      subject: SubscriptionSubject,
      options: ActorRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PUT',
          path: `${root(organizationId)}/subscription`,
          body: subject,
          signal: options.signal,
          headers: actorHeaders(options),
        },
        subscriptionSchema
      )
    },
    /** Unsubscribes the acting user; the opt-out sticks against automatic follows. */
    unsubscribe(
      organizationId: string,
      subject: SubscriptionSubject,
      options: ActorRequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/subscription${subjectQuery(subject)}`,
          signal: options.signal,
          headers: actorHeaders(options),
        },
        subscriptionSchema
      )
    },
    unfollow(
      organizationId: string,
      input: UnfollowInput & RequestOptions
    ) {
      const { signal, ...params } = input
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}${toUnfollowQueryString(params)}`,
          signal,
        },
        unfollowResultSchema
      )
    },
  }
}
