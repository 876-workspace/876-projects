import type { ReactNode } from 'react'
import { renderToReadableStream } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * The signed-in layout as it is streamed: what goes out before access is known,
 * where each refusal leads, and that no optional read holds the frame.
 */

const state = vi.hoisted(() => ({
  cookies: {} as Record<string, string>,
  context: vi.fn(),
  access: vi.fn(),
  session: vi.fn(),
  frame: vi.fn(),
  page: vi.fn(),
}))

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) =>
      state.cookies[name] ? { name, value: state.cookies[name] } : undefined,
    getAll: () =>
      Object.entries(state.cookies).map(([name, value]) => ({ name, value })),
  }),
  headers: async () => new Headers(),
}))
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  },
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegments: () => [],
  useParams: () => ({}),
}))
vi.mock('next/font/google', () => ({
  Inter: () => ({ variable: 'inter' }),
  Geist_Mono: () => ({ variable: 'mono' }),
}))
vi.mock('@sentry/nextjs', () => ({ captureMessage: vi.fn() }))
vi.mock('@/lib/configuration', () => ({
  isLocalIdentity: () => false,
  projectsApiUrl: () => 'http://projects.test',
}))
vi.mock('@/lib/auth/context', () => ({
  getProjectsContextResult: state.context,
}))
vi.mock('@/lib/auth/access-context', () => ({
  resolveAccessContext: state.access,
  canAccess: (access: { permissions: string[] }, permission: string) =>
    access.permissions.includes(permission),
  canAccessModule: () => false,
}))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: state.session,
  isSignedSession: (session: { user: unknown }) => Boolean(session.user),
}))
vi.mock('@/lib/shell/app-frame', () => ({ readAppFrame: state.frame }))
vi.mock('@/lib/features', () => ({
  getFeatures: async () => ({
    uiFeatures: {
      searchBar: true,
      themeSwitcher: true,
      globalAdd: true,
      appSwitcher: true,
      orgSwitcher: true,
    },
  }),
}))

import RootLayout from '../layout'
import AppLayout from './layout'

const SESSION_COOKIE = '__Host-876-session'

function Page() {
  state.page()
  return <p>Protected page content</p>
}

const context = (overrides: Record<string, unknown> = {}) => ({
  status: 'ok',
  context: {
    userId: 'user_1',
    orgId: 'org_1',
    orgName: 'Acme Works',
    orgSlug: 'acme',
    role: 'member',
    organizations: [
      { id: 'org_1', name: 'Acme Works', slug: 'acme', role: 'member' },
    ],
    accessStatus: 'active',
    ...overrides,
  },
})

const access = (permissions: string[] = ['dashboard.view']) => ({
  status: 'ok',
  context: {
    subject: { userId: 'user_1' },
    modules: [],
    permissions,
    features: [],
    experiments: {},
  },
})

/** A token old enough that a refusal means signing in again. */
const OLD_TOKEN = `a.${Buffer.from('{"iat":1}').toString('base64url')}.b`

const session = {
  user: {
    id: 'user_1',
    email: 'ada@example.org',
    firstName: 'Ada',
    lastName: 'Lovelace',
    avatar: null,
  },
  accessToken: OLD_TOKEN,
}

const never = () => new Promise<never>(() => {})

/** Everything sent while access stays unanswered. */
async function renderPending(element: ReactNode) {
  const controller = new AbortController()
  const stream = await renderToReadableStream(element, {
    signal: controller.signal,
    onError: () => {},
  })
  controller.abort()
  return new Response(stream).text()
}

/** The whole response, once everything that can finish has. */
async function render(element: ReactNode) {
  const errors: string[] = []
  const stream = await renderToReadableStream(element, {
    onError: (error) => {
      errors.push((error as Error).message)
    },
  })
  await stream.allReady
  return { html: await new Response(stream).text(), errors }
}

beforeEach(() => {
  state.cookies = { [SESSION_COOKIE]: 'sealed' }
  state.context.mockResolvedValue(context())
  state.access.mockResolvedValue(access())
  state.session.mockResolvedValue(session)
  state.frame.mockImplementation(never)
})

describe('without a session cookie', () => {
  it('redirects to sign in before asking anything', async () => {
    state.cookies = { console_sidebar: 'true' }
    const fetch = vi.spyOn(globalThis, 'fetch')

    await expect(AppLayout({ children: <Page /> })).rejects.toThrow(
      /^NEXT_REDIRECT:\/login$/
    )

    for (const read of [
      state.context,
      state.access,
      state.session,
      state.frame,
      fetch,
    ])
      expect(read).not.toHaveBeenCalled()
    fetch.mockRestore()
  })
})

describe('while access is being confirmed', () => {
  it('sends the theme, the background and the skeleton, and no page', async () => {
    state.context.mockImplementation(never)
    const html = await renderPending(
      <RootLayout>{await AppLayout({ children: <Page /> })}</RootLayout>
    )

    const style = html.indexOf('html.dark{background:#111214')
    const script = html.indexOf('localStorage.getItem("theme")')
    expect(style).toBeGreaterThan(-1)
    expect(script).toBeGreaterThan(style)
    expect(html).toContain('aria-label="Loading 876 Projects"')
    expect(html).not.toContain('Protected page content')
    expect(html).not.toContain('Acme Works')
    expect(html).not.toContain('Ada')
    expect(state.page).not.toHaveBeenCalled()
  })

  it('keeps the sidebar collapsed when it was left collapsed', async () => {
    state.context.mockImplementation(never)
    state.cookies.console_sidebar = 'false'
    const html = await renderPending(await AppLayout({ children: <Page /> }))

    expect(html).toContain('data-state="collapsed"')
  })
})

describe('refusals', () => {
  const unavailable = { status: 'unavailable', code: 'auth/invalid-token' }

  it.each([
    ['signed out', { status: 'signed-out' }, null, '/login'],
    [
      'a refused session',
      { status: 'signed-out', rejected: true },
      null,
      '/login?reauth=1',
    ],
    ['an outage', { status: 'unavailable' }, null, '/unavailable'],
    ['no organization', { status: 'no-organization' }, null, '/onboarding'],
    [
      'a blocked organization',
      context({ accessStatus: 'blocked' }),
      null,
      '/no-access',
    ],
    [
      'an inactive organization, for a member',
      context({ accessStatus: 'none' }),
      null,
      '/no-access',
    ],
    [
      'an inactive organization, for an admin',
      context({ accessStatus: 'none', role: 'admin' }),
      null,
      '/onboarding',
    ],
    ['no permissions', context(), access([]), '/no-access'],
    ['a rejected token', context(), unavailable, '/login?reauth=1'],
  ])(
    'for %s redirects and renders no page',
    async (_, result, answer, target) => {
      state.context.mockResolvedValue(result)
      if (answer) state.access.mockResolvedValue(answer)

      const { html, errors } = await render(
        await AppLayout({ children: <Page /> })
      )

      expect(errors).toEqual([`NEXT_REDIRECT:${target}`])
      expect(html).not.toContain('Protected page content')
      expect(state.page).not.toHaveBeenCalled()
      expect(state.frame).not.toHaveBeenCalled()
    }
  )
})

describe('the optional reads', () => {
  it.each([
    ['never answer', never],
    ['fail', () => Promise.reject(new Error('Projects is unavailable.'))],
  ])('do not hold the frame or the page when they %s', async (_, read) => {
    state.frame.mockImplementation(read)

    const { html, errors } = await render(
      await AppLayout({ children: <Page /> })
    )

    expect(errors).toEqual([])
    expect(html).toContain('aria-label="Projects sidebar"')
    expect(html).toContain('Acme Works')
    expect(html).toContain('Protected page content')
  })
})
