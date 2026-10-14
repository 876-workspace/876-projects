import { afterEach, expect, it, vi } from 'vitest'
import { commands, page } from 'vitest/browser'
import { createRoot, type Root } from 'react-dom/client'
import { useLiveDelivery } from '../src/features/live/hooks/use-live-delivery'
import { LiveDeliverySection } from '../src/features/live/components/live-delivery-section'
import { liveScope } from '../src/features/live/live-fixtures'
import type {} from './live.browser.commands'
import '../src/app/globals.css'

vi.mock('@sentry/nextjs', () => ({
  addBreadcrumb: vi.fn(),
  captureMessage: vi.fn(),
  metrics: { distribution: vi.fn(), count: vi.fn() },
}))

let root: Root | undefined
afterEach(async () => {
  root?.unmount()
  document.body.replaceChildren()
  await commands.resetLive()
})
function Surface() {
  const live = useLiveDelivery([], null, true, false, 'error')
  return <LiveDeliverySection {...live} variant="embedded" />
}
async function mount(holdFirst: boolean) {
  await commands.interceptLive(
    JSON.stringify({
      data: {
        object: 'list',
        data: [liveScope()],
        has_more: false,
        total_count: 1,
        url: '/delivery/active-scopes',
        generatedAt: 1000,
      },
    }),
    holdFirst
  )
  const host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  root.render(<Surface />)
}

it('recovers a real intercepted hung fetch on a coalesced bfcache-style resume without reloading', async () => {
  await mount(true)
  await expect.poll(async () => (await commands.liveRequests()).length).toBe(1)
  expect(document.querySelectorAll('article')).toHaveLength(0)
  window.dispatchEvent(new Event('pagehide'))
  window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  window.dispatchEvent(new Event('focus'))
  document.dispatchEvent(new Event('visibilitychange'))
  await expect
    .element(
      page.getByRole('heading', { name: 'Truthful Live Delivery Tracking' })
    )
    .toBeVisible()
  const calls = await commands.liveRequests()
  expect(calls).toHaveLength(2)
  expect(calls.every((call) => !call.conditional)).toBe(true)
  await page
    .getByRole('button', { name: 'Expand Truthful Live Delivery Tracking' })
    .click()
  window.dispatchEvent(new Event('focus'))
  await expect.poll(async () => (await commands.liveRequests()).length).toBe(3)
  await expect
    .element(
      page.getByRole('button', {
        name: 'Collapse Truthful Live Delivery Tracking',
      })
    )
    .toBeVisible()
})

it('retains the card through offline transport and recovers on the online signal', async () => {
  await mount(false)
  await expect
    .element(
      page.getByRole('heading', { name: 'Truthful Live Delivery Tracking' })
    )
    .toBeVisible()
  await commands.offlineLive(true)
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  window.dispatchEvent(new Event('pagehide'))
  window.dispatchEvent(new Event('pageshow'))
  await expect.element(page.getByRole('status')).toHaveTextContent('Offline')
  await expect
    .element(
      page.getByRole('heading', { name: 'Truthful Live Delivery Tracking' })
    )
    .toBeVisible()
  await commands.offlineLive(false)
  online.mockRestore()
  window.dispatchEvent(new Event('online'))
  await expect.poll(() => document.querySelector('[role="status"]')).toBeNull()
  await expect
    .element(
      page.getByRole('heading', { name: 'Truthful Live Delivery Tracking' })
    )
    .toBeVisible()
})

it('bounds a real hung network request without lifecycle events', async () => {
  await mount(true)
  await expect.poll(async () => (await commands.liveRequests()).length).toBe(1)
  // The unknown/empty seed uses the existing 30s cadence after its 10s timeout.
  await expect
    .poll(
      async () =>
        page
          .getByRole('heading', { name: 'Truthful Live Delivery Tracking' })
          .isVisible(),
      { timeout: 45_000 }
    )
    .toBe(true)
  expect(await commands.liveRequests()).toHaveLength(2)
})

it('revalidates after Chromium freeze/resume with the card still mounted', async ({
  skip,
}) => {
  await mount(false)
  await expect
    .element(
      page.getByRole('heading', { name: 'Truthful Live Delivery Tracking' })
    )
    .toBeVisible()
  const chromium = await commands.freezeLive()
  if (!chromium) skip()
  await expect.poll(async () => (await commands.liveRequests()).length).toBe(2)
  await expect
    .element(
      page.getByRole('heading', { name: 'Truthful Live Delivery Tracking' })
    )
    .toBeVisible()
})
