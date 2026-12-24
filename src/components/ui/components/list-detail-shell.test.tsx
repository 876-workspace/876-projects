import { describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

import {
  useListDetailRoute,
  usePathDetailSegments,
} from './list-detail-shell.js'

const mocks = vi.hoisted(() => ({ segments: [] as string[], pathname: '/' }))

vi.mock('next/navigation', () => ({
  useSelectedLayoutSegments: () => mocks.segments,
  usePathname: () => mocks.pathname,
}))

function Probe({ takeover = [] as string[] }) {
  const route = useListDetailRoute(takeover)
  return <pre data-testid="route">{JSON.stringify(route)}</pre>
}

function route(takeover: string[] = []) {
  render(<Probe takeover={takeover} />)
  return JSON.parse(screen.getByTestId('route').textContent ?? '{}')
}

describe('useListDetailRoute', () => {
  it('opens on a record segment and reports its key', () => {
    mocks.segments = ['user_2kL9mN4q']

    expect(route()).toEqual({
      segments: ['user_2kL9mN4q'],
      detailKey: 'user_2kL9mN4q',
      open: true,
      takeover: false,
    })
  })

  it('keeps the record open while a tab below it is active', () => {
    mocks.segments = ['user_2kL9mN4q', 'permissions']

    expect(route()).toEqual({
      segments: ['user_2kL9mN4q', 'permissions'],
      detailKey: 'user_2kL9mN4q',
      open: true,
      takeover: false,
    })
  })

  it('drops parallel-route slots as well as route groups', () => {
    mocks.segments = ['@modal', '(list)']

    expect(route()).toEqual({
      segments: [],
      detailKey: null,
      open: false,
      takeover: false,
    })
  })

  it('reports takeover and not open for a named takeover segment', () => {
    mocks.segments = ['new']

    expect(route(['new', 'edit'])).toEqual({
      segments: ['new'],
      detailKey: null,
      open: false,
      takeover: true,
    })
  })

  it('reports takeover for a segment nested below a record', () => {
    mocks.segments = ['role_admin', 'edit']

    expect(route(['edit'])).toEqual({
      segments: ['role_admin', 'edit'],
      detailKey: null,
      open: false,
      takeover: true,
    })
  })
})

function PathProbe({ base }: { base: string }) {
  return (
    <pre data-testid="path">{JSON.stringify(usePathDetailSegments(base))}</pre>
  )
}

function pathSegments(pathname: string, base = '/users') {
  mocks.pathname = pathname
  render(<PathProbe base={base} />)
  const value = JSON.parse(screen.getByTestId('path').textContent ?? 'null')
  cleanup()
  return value
}

describe('usePathDetailSegments', () => {
  // Regression: inside a parallel-route slot, layout segments describe the
  // slot, so a list reading them never collapsed when a record opened.
  it('reports no segments on the index route', () => {
    expect(pathSegments('/users')).toEqual([])
  })

  it('reports the record key when a record is open', () => {
    expect(pathSegments('/users/alejandra')).toEqual(['alejandra'])
  })

  it('reports nested tab segments after the record key', () => {
    expect(pathSegments('/users/alejandra/invoices')).toEqual([
      'alejandra',
      'invoices',
    ])
  })

  it('ignores a sibling path that only shares the prefix text', () => {
    expect(pathSegments('/users-archive/alejandra')).toEqual([])
  })

  it('accepts a base path with a trailing slash', () => {
    expect(pathSegments('/orgs/acme', '/orgs/')).toEqual(['acme'])
  })

  it('decodes encoded segments and keeps malformed ones raw', () => {
    expect(pathSegments('/users/a%20b/%E0%A4%A')).toEqual(['a b', '%E0%A4%A'])
  })
})
