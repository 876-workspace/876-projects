import { beforeEach, expect, it, vi } from 'vitest'
import type { ReactElement } from 'react'
import { defaultLayout } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  dashboard: vi.fn(),
  sessions: vi.fn(),
  myWork: vi.fn(),
  metrics: vi.fn(),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    homeDashboard: { retrieve: mocks.dashboard },
    agentSessions: { list: mocks.sessions },
    myWork: { retrieve: mocks.myWork },
    metrics: { query: mocks.metrics },
    delivery: {
      fleet: { retrieve: async () => ({ data: null, error: null }) },
    },
  },
}))
vi.mock('@/lib/auth/session', () => ({
  getAuthSession: async () => null,
  isSignedSession: () => false,
}))

import {
  createHomeReads,
  HomeLiveSeed,
  homeSlots,
} from '@/features/layouts/home-tiles'

type ServerElement = ReactElement<
  Record<string, unknown>,
  (props: Record<string, unknown>) => Promise<ReactElement>
>

/** Runs each tile's server component, as a render of the page would. */
async function drawDefaultHome(canViewDelivery: boolean) {
  const reads = createHomeReads({
    orgId: 'org',
    userId: 'user',
    permissions: [],
    completedScope: undefined,
    canViewDelivery,
  })
  const slots = homeSlots(defaultLayout('home'), reads)
  const tiles = Object.values(slots).map(
    (slot) => (slot as ReactElement<{ children: ServerElement }>).props.children
  )
  await Promise.all([
    HomeLiveSeed({ reads }),
    ...tiles.map((tile) => tile.type(tile.props)),
  ])
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.dashboard.mockResolvedValue({
    data: { projects: [], generatedAt: 1 },
    error: null,
  })
  mocks.myWork.mockResolvedValue({ data: null, error: null })
  mocks.metrics.mockResolvedValue({
    data: null,
    error: { code: 'x', message: 'down' },
  })
  mocks.sessions.mockResolvedValue({ data: { sessions: [] }, error: null })
})

it('reads each source of the default Home once, however many tiles use it', async () => {
  await drawDefaultHome(true)

  expect(mocks.dashboard).toHaveBeenCalledTimes(1)
  expect(mocks.sessions).toHaveBeenCalledTimes(1)
  expect(mocks.myWork).toHaveBeenCalledTimes(1)
  expect(mocks.metrics.mock.calls.map(([, query]) => query.scope.type)).toEqual(
    ['user', 'organization']
  )
})

it('reads no agent sessions without delivery access', async () => {
  await drawDefaultHome(false)

  expect(mocks.sessions).not.toHaveBeenCalled()
})

it('starts the session list before the other reads have ended', () => {
  const pending = new Promise<never>(() => {})
  mocks.dashboard.mockReturnValue(pending)
  mocks.myWork.mockReturnValue(pending)
  mocks.metrics.mockReturnValue(pending)

  void drawDefaultHome(true)

  expect(mocks.sessions).toHaveBeenCalledTimes(1)
})
