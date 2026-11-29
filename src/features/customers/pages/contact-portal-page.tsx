import type { ReactNode } from 'react'
import type { ClientError, Result } from '@876/projects'
import {
  canAccess,
  DEFAULT_PORTAL_BASE,
  PORTAL_SECTIONS,
  portalEngagementHref,
  sectionFromSegment,
} from '../contact-portal/constants.js'
import { PortalShell } from '../contact-portal/portal-shell.js'
import {
  PortalError,
  PortalForbidden,
  PortalNotFound,
  PortalSignedOut,
} from '../contact-portal/portal-states.js'
import {
  DeliverablesReviewView,
  DocumentsView,
  EngagementOverviewView,
  InvoicesView,
  PortalChangelogView,
  PortalHomeView,
  RequestsView,
  ScopeReviewView,
} from '../contact-portal/views.js'
import type { HostedWebClient } from '../data/context.js'
import { customerErrorMessage } from '../data/loaders.js'
import { firstParam, type SearchParams } from '../data/period.js'
import {
  decidePortalApproval,
  runPortalAction,
  submitPortalRequest,
} from '../data/portal-actions.js'

export type ContactPortalPageProps = {
  organizationId: string
  /** The host's service-credential client; it never carries a user. */
  client: HostedWebClient
  /** The contact session token from the host's cookie. */
  sessionToken: string | null
  /** Path segments after the portal base, for example `['engagements', id, 'scope']`. */
  path: readonly string[]
  searchParams: SearchParams
  baseHref?: string
  /** Set by the host when a sign-in link could not be exchanged. */
  linkStatus?: 'invalid'
}

/** Maps an API error to the matching portal state. */
function stateFor(error: ClientError, what: string): ReactNode {
  if (error.code === 'projects/customers-portal-session-required')
    return <PortalSignedOut reason="ended" />
  if (error.code === 'projects/customers-portal-forbidden')
    return <PortalForbidden what={what} />
  if (error.code === 'projects/customers-engagement-not-found')
    return <PortalNotFound />
  return <PortalError message={customerErrorMessage(error)} />
}

async function guarded<T>(
  run: () => Promise<Result<T>>
): Promise<{ data: T } | { error: ClientError }> {
  try {
    const res = await run()
    return res.error ? { error: res.error } : { data: res.data }
  } catch (error) {
    return {
      error: {
        code: 'projects/unavailable',
        message: customerErrorMessage(error),
      },
    }
  }
}

/**
 * The client contact portal. Every view is driven by the capabilities the
 * contact holds on the engagement; the API enforces the same rules, so hiding
 * a section here is a courtesy and never the control.
 */
export default async function ContactPortalPage(
  props: ContactPortalPageProps
): Promise<ReactNode> {
  const { organizationId, client, sessionToken, path, searchParams } = props
  const baseHref = props.baseHref ?? DEFAULT_PORTAL_BASE

  if (props.linkStatus === 'invalid')
    return <PortalSignedOut reason="expired-link" />
  if (!sessionToken) return <PortalSignedOut reason="missing" />

  const portal = client.contactPortal
  const me = await guarded(() => portal.me(organizationId, sessionToken))
  if ('error' in me) return stateFor(me.error, 'the portal')

  const engagementId = path[0] === 'engagements' ? path[1] : undefined
  if (!engagementId)
    return (
      <PortalHomeView baseHref={baseHref} engagements={me.data.engagements} />
    )

  const summary = me.data.engagements.find((item) => item.id === engagementId)
  if (!summary) return <PortalNotFound />
  const section = sectionFromSegment(path[2])
  if (!section || path.length > 3) return <PortalNotFound />

  const definition = PORTAL_SECTIONS.find((item) => item.key === section)!
  const returnHref = portalEngagementHref(
    baseHref,
    engagementId,
    definition.segment
  )
  const shell = (body: ReactNode) => (
    <PortalShell
      baseHref={baseHref}
      engagementId={engagementId}
      title={summary.name}
      capabilities={summary.capabilities}
      active={section}
      error={firstParam(searchParams, 'error')}
    >
      {body}
    </PortalShell>
  )
  if (!canAccess(summary.capabilities, definition.requires))
    return shell(<PortalForbidden what={definition.label.toLowerCase()} />)

  async function decide(formData: FormData) {
    'use server'
    return runPortalAction(organizationId, returnHref, (ctx) =>
      decidePortalApproval(ctx, {
        approvalId: String(formData.get('approvalId') ?? ''),
        decision: String(formData.get('decision') ?? ''),
        subjectHash: String(formData.get('subjectHash') ?? ''),
        exceptions: String(formData.get('exceptions') ?? ''),
      })
    )
  }

  async function submitRequest(formData: FormData) {
    'use server'
    return runPortalAction(organizationId, returnHref, (ctx) =>
      submitPortalRequest(ctx, String(engagementId), {
        subject: String(formData.get('subject') ?? ''),
        body: String(formData.get('body') ?? ''),
        classification: String(formData.get('classification') ?? ''),
      })
    )
  }

  const what = definition.label.toLowerCase()
  const token = sessionToken
  switch (section) {
    case 'overview': {
      const res = await guarded(() =>
        portal.engagement(organizationId, token, engagementId)
      )
      return shell(
        'error' in res ? (
          stateFor(res.error, what)
        ) : (
          <EngagementOverviewView engagement={res.data} />
        )
      )
    }
    case 'scope': {
      const [baseline, orders] = await Promise.all([
        guarded(() => portal.baseline(organizationId, token, engagementId)),
        guarded(() => portal.changeOrders(organizationId, token, engagementId)),
      ])
      if ('error' in baseline) return shell(stateFor(baseline.error, what))
      if ('error' in orders) return shell(stateFor(orders.error, what))
      return shell(
        <ScopeReviewView
          baseline={baseline.data}
          changeOrders={orders.data}
          onDecide={decide}
        />
      )
    }
    case 'deliverables': {
      const res = await guarded(() =>
        portal.deliverables(organizationId, token, engagementId)
      )
      return shell(
        'error' in res ? (
          stateFor(res.error, what)
        ) : (
          <DeliverablesReviewView deliverables={res.data} onDecide={decide} />
        )
      )
    }
    case 'changelog': {
      const res = await guarded(() =>
        portal.changelog(organizationId, token, engagementId)
      )
      return shell(
        'error' in res ? (
          stateFor(res.error, what)
        ) : (
          <PortalChangelogView changelog={res.data} />
        )
      )
    }
    case 'requests': {
      const res = await guarded(() =>
        portal.requests(organizationId, token, engagementId)
      )
      return shell(
        'error' in res ? (
          stateFor(res.error, what)
        ) : (
          <RequestsView requests={res.data} onSubmit={submitRequest} />
        )
      )
    }
    case 'documents': {
      const res = await guarded(() =>
        portal.documents(organizationId, token, engagementId)
      )
      return shell(
        'error' in res ? (
          stateFor(res.error, what)
        ) : (
          <DocumentsView documents={res.data} />
        )
      )
    }
    case 'invoices': {
      const res = await guarded(() =>
        portal.invoices(organizationId, token, engagementId)
      )
      return shell(
        'error' in res ? (
          stateFor(res.error, what)
        ) : (
          <InvoicesView invoices={res.data} />
        )
      )
    }
  }
}
