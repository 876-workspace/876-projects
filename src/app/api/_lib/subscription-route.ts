import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'
import type { SubscriptionSubject } from '@876/projects'

import { projects } from '@/lib/clients/projects'

type Actor = { orgId: string; userId: string }

/**
 * Subscription read/write for an Issue or Project. The acting user always
 * comes from the session and is attested to the service; the browser never
 * sends a user id.
 */
export async function handleSubscription(
  method: 'GET' | 'PUT' | 'DELETE',
  actor: Actor,
  subject: SubscriptionSubject
): Promise<Response> {
  const options = { actorUserId: actor.userId }
  const result =
    method === 'GET'
      ? await projects.followers.subscription(actor.orgId, subject, options)
      : method === 'PUT'
        ? await projects.followers.subscribe(actor.orgId, subject, options)
        : await projects.followers.unsubscribe(actor.orgId, subject, options)
  if (result.error || !result.data)
    return apiJson(
      { error: result.error?.message ?? 'The subscription could not be updated.' },
      { status: 400 }
    )
  return apiJson({ data: result.data })
}
