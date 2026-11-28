import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import type { PortalSession } from '@876/projects/customers'
import type { ActionResult } from './actions.js'
import { customerErrorMessage } from './loaders.js'
import type { HostedWebClient } from './context.js'
import { resolvePortalHost } from './portal-host.js'
import { withQuery } from './period.js'

const OK: ActionResult = { ok: true }
const failure = (message: string): ActionResult => ({ ok: false, message })

export type PortalActionContext = {
  organizationId: string
  client: HostedWebClient
  sessionToken: string
}

const SIGNED_OUT =
  'Your session has ended. Open the sign-in link from your email again.'

export const CLASSIFICATIONS_FOR_CLIENTS = [
  'defect',
  'feature',
  'change',
  'content',
  'support',
  'inquiry',
  'clarification',
] as const

export async function decidePortalApproval(
  ctx: PortalActionContext,
  values: {
    approvalId?: string
    decision?: string
    subjectHash?: string
    exceptions?: string
  }
): Promise<ActionResult> {
  const approvalId = values.approvalId?.trim()
  const subjectHash = values.subjectHash?.trim()
  if (!approvalId || !subjectHash)
    return failure('Reload the page and try again.')
  const decision = values.decision
  if (
    decision !== 'approved' &&
    decision !== 'rejected' &&
    decision !== 'conditional'
  )
    return failure('Choose approve, decline or approve with conditions.')
  const exceptions = values.exceptions?.trim()
  if (decision === 'conditional' && !exceptions)
    return failure('Describe the conditions for a conditional approval.')
  try {
    const res = await ctx.client.contactPortal.decide(
      ctx.organizationId,
      ctx.sessionToken,
      approvalId,
      { decision, subjectHash, ...(exceptions ? { exceptions } : {}) }
    )
    return res.error ? failure(customerErrorMessage(res.error)) : OK
  } catch (error) {
    return failure(customerErrorMessage(error))
  }
}

export async function submitPortalRequest(
  ctx: PortalActionContext,
  engagementId: string,
  values: { subject?: string; body?: string; classification?: string }
): Promise<ActionResult> {
  const subject = values.subject?.trim()
  const body = values.body?.trim()
  if (!subject) return failure('Enter a short subject.')
  if (!body) return failure('Describe what you need.')
  const classification = (
    CLASSIFICATIONS_FOR_CLIENTS as readonly string[]
  ).includes(values.classification ?? '')
    ? values.classification
    : undefined
  try {
    const res = await ctx.client.contactPortal.submitRequest(
      ctx.organizationId,
      ctx.sessionToken,
      engagementId,
      { subject, body, ...(classification ? { classification } : {}) }
    )
    return res.error ? failure(customerErrorMessage(res.error)) : OK
  } catch (error) {
    return failure(customerErrorMessage(error))
  }
}

export type PortalSignIn =
  | { status: 'ok'; session: PortalSession }
  | { status: 'invalid' }
  | { status: 'error'; message: string }

/**
 * Exchanges a magic-link token for a contact session. The host calls this from
 * its sign-in route and, on success, sets the session cookie itself.
 */
export async function verifyPortalSignIn(
  client: HostedWebClient,
  organizationId: string,
  token: string
): Promise<PortalSignIn> {
  try {
    const res = await client.contactPortal.verifyLink(organizationId, token)
    if (res.error === null) return { status: 'ok', session: res.data }
    return res.error.code === 'projects/customers-portal-link-invalid'
      ? { status: 'invalid' }
      : { status: 'error', message: customerErrorMessage(res.error) }
  } catch (error) {
    return { status: 'error', message: customerErrorMessage(error) }
  }
}

/** Ends the contact session on the server; the host clears the cookie. */
export async function endPortalSession(
  client: HostedWebClient,
  organizationId: string,
  sessionToken: string
): Promise<void> {
  try {
    await client.contactPortal.endSession(organizationId, sessionToken)
  } catch {
    // The host clears its cookie regardless.
  }
}

/**
 * Runs one portal server action body with the host's service client and the
 * contact's session, then returns to the page, carrying a failure in `?error=`.
 */
export async function runPortalAction(
  organizationId: string,
  returnHref: string,
  body: (ctx: PortalActionContext) => Promise<ActionResult>
): Promise<never> {
  const host = await resolvePortalHost()
  const result: ActionResult = !host
    ? failure('The portal is not available right now.')
    : !host.sessionToken
      ? failure(SIGNED_OUT)
      : await body({
          organizationId,
          client: host.client,
          sessionToken: host.sessionToken,
        })
  const [path = returnHref] = returnHref.split('?')
  revalidatePath(path)
  return redirect(
    withQuery(returnHref, { error: result.ok ? undefined : result.message })
  )
}
