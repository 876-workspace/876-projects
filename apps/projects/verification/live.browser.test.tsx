import { afterEach, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { createRoot, hydrateRoot, type Root } from 'react-dom/client'
import { suppressProjectsHydrationDiagnostics } from '../src/lib/hydration-diagnostics'
import { LiveScopeCard } from '../src/features/live/components/live-scope-card'
import { liveScope } from '../src/features/live/live-fixtures'
import '../src/app/globals.css'

let root: Root | undefined
afterEach(() => {
  root?.unmount()
  document.body.replaceChildren()
})

for (const width of [320, 375, 390, 430])
  for (const theme of ['light', 'dark']) {
    it(`keeps collapsed and expanded delivery usable at ${width}px in ${theme}`, async () => {
      await page.viewport(width, 900)
      document.documentElement.dataset.theme = theme
      document.documentElement.classList.toggle('dark', theme === 'dark')
      document.body.style.cssText =
        'margin:0;background:var(--projects-canvas);padding:16px;font-family:Arial,sans-serif'
      const host = document.createElement('div')
      document.body.append(host)
      const scope = liveScope()
      scope.currentWork[0]!.currentStep = {
        id: 'review',
        key: 'review',
        status: 'running',
        title:
          'Fix review findings and verify the complete mobile checklist, task progress and resumed execution identity',
      }
      scope.progress.tasks = {
        total: 9,
        completed: 5,
        inProgress: 1,
        blocked: 0,
        failed: 0,
      }
      scope.currentWork[0]!.activeExecutions[0]!.rawModelIdentifier =
        'gpt-6.1-sol'
      scope.currentWork[0]!.activeExecutions[0]!.harnessName = 'Codex CLI'
      root = createRoot(host)
      root.render(<LiveScopeCard scope={scope} now={1000} />)
      await expect
        .element(page.getByRole('heading', { name: scope.scope.title }))
        .toBeVisible()
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width)
      const metadata = host.querySelector('header > div')!
      const timestamp = metadata.querySelector('time')!
      const toggle = metadata.querySelector('button')!
      expect(timestamp.getBoundingClientRect().top).toBeGreaterThanOrEqual(
        toggle.getBoundingClientRect().top
      )
      expect(timestamp.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        toggle.getBoundingClientRect().bottom
      )
      expect(metadata.getBoundingClientRect().height).toBe(44)
      const bar = host.querySelector('[role="progressbar"]')!
      expect(bar.children).toHaveLength(9)
      for (const block of bar.children) {
        expect(block.getBoundingClientRect().width).toBeGreaterThanOrEqual(8)
        expect(block.getBoundingClientRect().height).toBe(6)
      }
      await page
        .getByRole('button', { name: `Expand ${scope.scope.title}` })
        .click()
      await expect
        .element(page.getByRole('link', { name: scope.scope.title }))
        .toBeVisible()
      const description = host.querySelector(
        '[aria-label="Current work"] > span:last-child'
      )!
      expect(getComputedStyle(description).whiteSpace).toBe('normal')
      expect(description.getBoundingClientRect().height).toBeGreaterThan(30)
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width)
      for (const link of host.querySelectorAll('nav > a'))
        expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
    })
  }

it('suppresses a real hydration mismatch through the Projects app-wide filter', async () => {
  const restore = suppressProjectsHydrationDiagnostics()
  try {
    const host = document.createElement('div')
    host.innerHTML = '<span>Server clock</span>'
    document.body.append(host)
    root = hydrateRoot(host, <span>Browser clock</span>, {
      // Browser harnesses replace native reportError before module evaluation;
      // route through the current global hook as Projects instrumentation does.
      onRecoverableError: (error) => window.reportError(error),
    })
    await expect.element(page.getByText('Browser clock')).toBeVisible()
  } finally {
    restore()
  }
})
