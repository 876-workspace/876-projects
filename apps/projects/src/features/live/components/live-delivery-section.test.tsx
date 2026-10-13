import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { LiveDeliverySection } from './live-delivery-section'
import { liveScope } from '../live-fixtures'

afterEach(cleanup)
function scopes() {
  return Array.from({ length: 5 }, (_, index) => {
    const scope = liveScope()
    scope.scope.id = `scope-${index}`
    scope.scope.title = `Work ${index}`
    scope.lifecycle!.state = index === 4 ? 'blocked' : 'live'
    return scope
  })
}
it('uses the shared cards on Home, attention first, capped at three with See all', () => {
  const { container } = render(
    <LiveDeliverySection scopes={scopes()} now={1000} />
  )
  expect(container.querySelectorAll('article')).toHaveLength(3)
  expect(container.querySelector('article h3')?.textContent).toBe('Work 4')
  expect(
    screen.getByRole('link', { name: 'See all' }).getAttribute('href')
  ).toBe('/delivery/live')
  expect(screen.queryByText(/live agent/)).toBeNull()
})
it('renders all scopes on the Live page and bounds recent activity to five', () => {
  const { container } = render(
    <LiveDeliverySection scopes={scopes()} now={1000} includeAttention />
  )
  expect(container.querySelectorAll('article')).toHaveLength(5)
  expect(screen.queryByRole('link', { name: 'See all' })).toBeNull()
  expect(
    screen.getByRole('region', { name: 'Blocked and paused' })
  ).toBeTruthy()
})
