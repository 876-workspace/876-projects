import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { resolveActionClient } from './action-client'
import type { DeliveryLibraryWebContext } from './delivery-library-loaders'
import { withQuery } from './period'

export type ActionResult = { ok: true; href?: string } | { ok: false; message: string }

/**
 * Ends an inline server action: revalidates the page and redirects back to
 * `returnHref`, carrying a failure message in `?error=` so the page can show
 * it. `redirect` throws by design, so call this last.
 */
export function finishAction(result: ActionResult, returnHref: string): never {
  const [path = returnHref] = returnHref.split('?')
  revalidatePath(path)
  redirect(
    withQuery(returnHref, { error: result.ok ? undefined : result.message })
  )
}

/** The primitive ids an inline server action may capture (never the client). */
export type ActionIds = Pick<
  DeliveryLibraryWebContext,
  'organizationId' | 'userId'
>

/**
 * Runs one server action body with a freshly resolved client and ends it with
 * `finishAction`. Use as the whole body of an inline `'use server'` function.
 */
export async function runPageAction(
  ids: ActionIds,
  returnHref: string,
  body: (ctx: DeliveryLibraryWebContext) => Promise<ActionResult>
): Promise<never> {
  const context = await resolveActionClient(ids.organizationId, ids.userId)
  const result: ActionResult = context
    ? await body(context)
    : {
        ok: false,
        message:
          'Your account or organization changed. Reload the page and try again.',
      }
  return finishAction(result, result.ok ? result.href ?? returnHref : returnHref)
}
