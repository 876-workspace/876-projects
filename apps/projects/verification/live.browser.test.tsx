import { afterEach, expect, it } from 'vitest'
import { page } from 'vitest/browser'
import { createRoot, type Root } from 'react-dom/client'
import { LiveScopeCard } from '../src/features/live/components/live-scope-card'
import { liveScope } from '../src/features/live/live-fixtures'
import '../src/app/globals.css'

let root: Root | undefined
afterEach(() => {
  root?.unmount()
  document.body.replaceChildren()
})

for (const width of [375, 430])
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
      scope.currentWork[0]!.activeExecutions[0]!.modelName = 'GPT-6.1 Sol'
      scope.currentWork[0]!.activeExecutions[0]!.harnessName = 'Codex CLI'
      root = createRoot(host)
      root.render(<LiveScopeCard scope={scope} now={1000} />)
      await expect
        .element(page.getByRole('heading', { name: scope.scope.title }))
        .toBeVisible()
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width)
      await page.screenshot({
        path: `/root/projects/876/apps/projects/verification/artifacts/live-delivery-${theme}-${width}-collapsed.png`,
        fullPage: true,
      })
      await page
        .getByRole('button', { name: `Expand ${scope.scope.title}` })
        .click()
      await expect
        .element(page.getByRole('link', { name: 'Open current Issue' }))
        .toBeVisible()
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width)
      for (const link of host.querySelectorAll('nav > a'))
        expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44)
      await page.screenshot({
        path: `/root/projects/876/apps/projects/verification/artifacts/live-delivery-${theme}-${width}-expanded.png`,
        fullPage: true,
      })
    })
  }
