import { render } from '@testing-library/react'
import { StrictMode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import * as Sentry from '@sentry/nextjs'
import ErrorBoundary from './(app)/error'
import SoftwareError from './(app)/projects/[projectId]/software/error'

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('@/design-system/adaptive/pwa/chunk-reload', () => ({
  useReloadOnChunkError: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useParams: () => ({}) }))
vi.mock('@/design-system/layout/page', () => ({
  Page: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  PageTitle: ({ children }: { children: React.ReactNode }) => (
    <h1>{children}</h1>
  ),
}))
vi.mock('@/design-system/primitives/button', () => ({ Button: 'button' }))

describe.each([ErrorBoundary, SoftwareError])(
  'error boundary %p',
  (Boundary) => {
    it('captures each error once with route and digest even in Strict Mode', () => {
      window.history.replaceState(
        {},
        '',
        '/projects/example/software?token=secret'
      )
      const error = Object.assign(new Error('Load failed'), {
        digest: 'abc123',
      })
      const retry = vi.fn()
      const view = render(
        <StrictMode>
          <Boundary error={error} retry={retry} />
        </StrictMode>
      )
      view.rerender(
        <StrictMode>
          <Boundary error={error} retry={retry} />
        </StrictMode>
      )
      expect(Sentry.captureException).toHaveBeenCalledExactlyOnceWith(error, {
        tags: { route: '/projects/example/software', digest: 'abc123' },
      })
      const nextError = new Error('Second failure')
      view.rerender(
        <StrictMode>
          <Boundary error={nextError} retry={retry} />
        </StrictMode>
      )
      expect(Sentry.captureException).toHaveBeenCalledTimes(2)
    })
  }
)
