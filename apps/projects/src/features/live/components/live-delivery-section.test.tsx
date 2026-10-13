import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { LiveDeliverySection } from './live-delivery-section'
import { liveScope } from '../live-fixtures'

afterEach(cleanup)
it('separates two Runs in one Milestone into cards with their own progress', () => {
  const scope = liveScope()
  const second = structuredClone(scope.currentWork[0]!)
  second.issue.id = 'second'
  second.issue.identifier = 'PROJ-2'
  second.issue.title = 'Second live run'
  second.run!.id = 'run-2'
  second.activeExecutions[0]!.id = 'execution-2'
  second.taskCounts = {
    total: 5,
    completed: 2,
    inProgress: 1,
    pending: 2,
    blocked: 0,
    failed: 0,
    canceled: 0,
    skipped: 0,
  }
  scope.currentWork.push(second)
  const { container } = render(
    <LiveDeliverySection scopes={[scope]} now={1000} includeAttention />
  )
  expect(container.querySelectorAll('article')).toHaveLength(2)
  expect(screen.getByRole('link', { name: 'Second live run' })).toHaveAttribute(
    'href',
    '/issues/PROJ-2'
  )
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '5')
})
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
  expect(screen.getByText(/live agent/)).toBeTruthy()
})
it('renders all scopes on the Live page', () => {
  const { container } = render(
    <LiveDeliverySection scopes={scopes()} now={1000} includeAttention />
  )
  expect(container.querySelectorAll('article')).toHaveLength(5)
  expect(screen.queryByRole('link', { name: 'See all' })).toBeNull()
  expect(
    screen.getByRole('region', { name: 'Blocked and paused' })
  ).toBeTruthy()
})
it('renders Home embedded runs in one divider-separated surface', () => {
  const { container } = render(
    <LiveDeliverySection scopes={scopes()} now={1000} variant="embedded" />
  )
  const articles = container.querySelectorAll('article')
  expect(articles).toHaveLength(3)
  for (const article of articles) {
    expect(article.className).not.toContain('rounded-')
    expect(article.className).not.toContain('border')
  }
  expect(container.querySelector('ul.divide-y')).not.toBeNull()
  expect(screen.getByText('Live & active work')).toBeTruthy()
  expect(
    screen
      .getByRole('heading', { name: 'Live & active work' })
      .closest('.rounded-card')
  ).toBeNull()
  expect(screen.getByText(/live agent/)).toBeTruthy()
  expect(
    screen.getByRole('link', { name: 'See all' }).getAttribute('href')
  ).toBe('/delivery/live')
})
it('keeps standalone cards on the attention-grouped Live page', () => {
  const { container } = render(
    <LiveDeliverySection
      scopes={scopes()}
      now={1000}
      includeAttention
      variant="embedded"
    />
  )
  const articles = container.querySelectorAll('article')
  expect(articles).toHaveLength(5)
  for (const article of articles) {
    expect(article.className).toContain('rounded-[20px]')
  }
})
