import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Result } from '@876/projects'
import type {
  EngagementChangelogResponse,
  PortalEngagement,
} from '@876/projects/customers'
import type { HostedWebClient } from '../data/context.js'
import { verifyPortalSignIn } from '../data/portal-actions.js'
import ContactPortalPage from '../pages/contact-portal-page.js'
import {
  PortalEmpty,
  PortalError,
  PortalForbidden,
  PortalNotFound,
  PortalSignedOut,
} from './portal-states.js'
import { formatPortalStatus } from './constants.js'
import { PortalChangelogView, PortalHomeView } from './views.js'

const revalidatePath = vi.hoisted(() => vi.fn())
const redirect = vi.hoisted(() =>
  vi.fn((url: string): never => {
    throw new Error(`NEXT_REDIRECT ${url}`)
  })
)
const resolvePortalHost = vi.hoisted(() => vi.fn())

vi.mock('next/cache', () => ({ revalidatePath }))
vi.mock('next/navigation', () => ({ redirect }))
vi.mock('../data/portal-host.js', () => ({ resolvePortalHost }))

type Props = Record<string, unknown>
function find(
  node: ReactNode,
  match: (e: ReactElement<Props>) => boolean
): ReactElement<Props> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const hit = find(child, match)
      if (hit) return hit
    }
    return null
  }
  if (!isValidElement(node)) return null
  const element = node as ReactElement<Props>
  if (match(element)) return element
  return find(element.props.children as ReactNode, match)
}
const ofType = (type: unknown) => (e: ReactElement) => e.type === type
const emptyOf = (id: string) => (e: ReactElement<Props>) =>
  e.type === PortalEmpty && e.props.testId === id
function all(
  node: ReactNode,
  match: (e: ReactElement<Props>) => boolean,
  out: ReactElement<Props>[] = []
) {
  if (Array.isArray(node)) node.forEach((child) => all(child, match, out))
  else if (isValidElement(node)) {
    const element = node as ReactElement<Props>
    if (match(element)) out.push(element)
    all(element.props.children as ReactNode, match, out)
  }
  return out
}

const ok = <T>(data: T): Promise<Result<T>> =>
  Promise.resolve({ data, error: null })
const err = (code: string, message = 'nope'): Promise<Result<never>> =>
  Promise.resolve({ data: null, error: { code, message } })

const engagement: PortalEngagement = {
  object: 'portal.engagement',
  id: 'eng_1',
  number: 1,
  name: 'Website Relaunch',
  status: 'active',
  type: 'project',
  startsAt: null,
  targetEndAt: null,
  capabilities: ['view', 'request'],
}

const changelog: EngagementChangelogResponse = {
  object: 'projects.engagement-changelog',
  engagementId: 'eng_1',
  engagementKey: 'ENG-1',
  engagementName: 'Website Relaunch',
  generatedAt: 86_400,
  hasMore: false,
  totalCount: 1,
  entries: [
    {
      deliverableId: 'dlv_1',
      name: 'Site Launch',
      description: 'Public marketing launch',
      projectId: 'prj_1',
      acceptedAt: 86_400,
      approvalDecision: 'conditional',
      approvalExceptions: 'Update footer copyright next week',
      previewUrl: 'https://preview.example',
      goal: { id: 'goal_1', name: 'Launch Goal' },
      release: {
        id: 'rel_1',
        name: 'v1.0.0',
        description: null,
        status: 'released',
        releaseDate: 86_400,
        releasedAt: 86_400,
      },
      issues: [
        { id: 'iss_1', identifier: 'WEB-1', title: 'Landing page copy' },
      ],
    },
  ],
}

function makeClient(capabilities: string[]) {
  const spies = {
    verifyLink: vi.fn(),
    endSession: vi.fn(),
    me: vi.fn(() =>
      ok({
        contactId: 'con_1',
        billingCustomerId: 'cus_1',
        engagements: [
          {
            id: 'eng_1',
            number: 1,
            name: 'Website Relaunch',
            status: 'active',
            type: 'project',
            capabilities,
          },
        ],
      })
    ),
    engagement: vi.fn(() => ok({ ...engagement, capabilities })),
    baseline: vi.fn(() => ok(null)),
    changeOrders: vi.fn(() => ok({ data: [], has_more: false })),
    deliverables: vi.fn(() => ok({ data: [], has_more: false })),
    changelog: vi.fn(() => ok(changelog)),
    requests: vi.fn(() => ok({ data: [], has_more: false })),
    submitRequest: vi.fn(() => ok({ id: 'crq_1' })),
    documents: vi.fn(() => ok({ data: [], has_more: false })),
    invoices: vi.fn(() => ok({ data: [], has_more: false })),
    decide: vi.fn(() => ok({ id: 'apr_1', decision: 'approved' })),
  }
  const client = {
    contactPortal: {
      verifyLink: spies.verifyLink,
      endSession: spies.endSession,
      me: spies.me,
      engagement: spies.engagement,
      baseline: spies.baseline,
      changeOrders: spies.changeOrders,
      deliverables: spies.deliverables,
      changelog: spies.changelog,
      requests: spies.requests,
      submitRequest: spies.submitRequest,
      documents: spies.documents,
      invoices: spies.invoices,
      decide: spies.decide,
    },
  } as unknown as HostedWebClient
  return { client, spies }
}

function render(
  client: HostedWebClient,
  path: string[] = [],
  extra: Partial<Parameters<typeof ContactPortalPage>[0]> = {}
) {
  return ContactPortalPage({
    organizationId: 'org_1',
    client,
    sessionToken: 'sess_1',
    path,
    searchParams: {},
    ...extra,
  })
}

describe('contact portal pages', () => {
  it('labels an invoice waiting for approval', () => {
    expect(formatPortalStatus('PENDING_APPROVAL')).toBe('Pending approval')
  })

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('shows signed-out states for missing sessions and invalid links', async () => {
    const { client, spies } = makeClient(['view'])
    const missing = await render(client, [], { sessionToken: null })
    expect(find(missing, ofType(PortalSignedOut))?.props.reason).toBe('missing')

    const expired = await render(client, [], { linkStatus: 'invalid' })
    expect(find(expired, ofType(PortalSignedOut))?.props.reason).toBe(
      'expired-link'
    )
    expect(spies.me).not.toHaveBeenCalled()
  })

  it('renders portal home and enforces section capabilities', async () => {
    const viewer = makeClient(['view'])
    const home = await render(viewer.client, [])
    expect(find(home, ofType(PortalHomeView))).not.toBeNull()

    const deniedInvoices = await render(viewer.client, [
      'engagements',
      'eng_1',
      'invoices',
    ])
    expect(find(deniedInvoices, ofType(PortalForbidden))).not.toBeNull()
    expect(viewer.spies.invoices).not.toHaveBeenCalled()

    const unknown = await render(viewer.client, ['engagements', 'eng_missing'])
    expect(find(unknown, ofType(PortalNotFound))).not.toBeNull()
  })

  it('maps session-ended and forbidden API errors', async () => {
    const { client, spies } = makeClient(['view'])
    spies.me.mockImplementationOnce(() =>
      err('projects/customers-portal-session-required')
    )
    const ended = await render(client, [])
    expect(find(ended, ofType(PortalSignedOut))?.props.reason).toBe('ended')

    spies.changelog.mockImplementationOnce(() =>
      err('projects/billing-unavailable', 'Changelog temporarily unavailable')
    )
    const errored = await render(client, ['engagements', 'eng_1', 'changelog'])
    expect(find(errored, ofType(PortalError))?.props.message).toContain(
      'Changelog temporarily unavailable'
    )
  })

  it('sanitizes unsafe preview links in PortalChangelogView', () => {
    expect(
      find(
        PortalChangelogView({ changelog: { ...changelog, entries: [] } }),
        emptyOf('portal-changelog-empty')
      )
    ).not.toBeNull()

    const view = PortalChangelogView({
      changelog: {
        ...changelog,
        entries: [
          changelog.entries[0]!,
          {
            ...changelog.entries[0]!,
            deliverableId: 'dlv_unsafe',
            previewUrl: 'javascript:alert(1)',
          },
        ],
      },
    })
    const links = all(view, (e) => e.type === 'a')
    expect(links).toHaveLength(1)
    expect(links[0]?.props.href).toBe('https://preview.example')
  })

  it('maps invalid sign-in link errors cleanly in verifyPortalSignIn', async () => {
    const { client, spies } = makeClient(['view'])
    spies.verifyLink.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/customers-portal-link-invalid',
        message: 'Expired',
      },
    })
    expect(await verifyPortalSignIn(client, 'org_1', 'bad')).toEqual({
      status: 'invalid',
    })
  })
})
