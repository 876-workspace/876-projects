import { afterEach, expect, it, vi } from 'vitest'
import { page } from 'vitest/browser'
import { createRoot, type Root } from 'react-dom/client'
import {
  ProjectsSection,
  ProjectsSectionHeader,
} from '../src/design-system/primitives/projects-section-header.js'
import { ProjectsTableCard } from '../src/design-system/data/projects-table-card.js'
import { ProjectsTabStrip } from '../src/design-system/layout/projects-tab-strip.js'
import '../src/app/globals.css'

vi.mock('next/navigation', () => ({ usePathname: () => '/record/section-7' }))

vi.mock('../src/lib/client/delivery.js', () => ({
  deliveryClient: {
    runTasks: async () => ({
      error: null,
      data: {
        data: ['pending', 'in-progress', 'completed'].map((status, index) => ({
          id: `todo-${index}`,
          title: `Change ${index}`,
          runAttempt: { runId: 'run-1', status },
        })),
      },
    }),
  },
}))

let root: Root | undefined
afterEach(() => {
  root?.unmount()
  document.body.replaceChildren()
})

for (const width of [320, 390, 1024])
  for (const theme of ['light', 'dark'])
    it(`keeps section headings and tab navigation usable at ${width}px in ${theme}`, async () => {
      await page.viewport(width, 900)
      document.documentElement.dataset.theme = theme
      document.documentElement.classList.toggle('dark', theme === 'dark')
      document.body.style.cssText = 'margin:0;padding:16px'
      const host = document.createElement('div')
      document.body.append(host)
      root = createRoot(host)
      root.render(
        <ProjectsSection aria-labelledby="surface-heading">
          <ProjectsSectionHeader
            id="surface-heading"
            title="Goal and exit criteria"
            detail="12 of 20 criteria verified"
            action={<button>Manage criteria</button>}
          />
          <ProjectsTableCard ariaLabel="Criteria">
            <p>Criteria content</p>
          </ProjectsTableCard>
          <ProjectsTabStrip
            tabs={Array.from({ length: 8 }, (_, i) => ({
              label: `Section ${i}`,
              href: `/record/section-${i}`,
            }))}
          />
        </ProjectsSection>
      )
      await expect
        .element(
          page.getByRole('heading', { name: 'Goal and exit criteria' })
        )
        .toBeVisible()
      const heading = host.querySelector('h2')!
      const card = host.querySelector('.projects-table-card')!
      expect(card.contains(heading)).toBe(false)
      expect(card.getBoundingClientRect().top).toBeGreaterThan(
        heading.getBoundingClientRect().bottom
      )
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width)
      for (const link of host.querySelectorAll('nav a'))
        expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(40)
      const active = host.querySelector<HTMLAnchorElement>(
        'a[aria-current="page"]'
      )!
      const track = host.querySelector<HTMLElement>('.projects-tab-track')!
      expect(active.getBoundingClientRect().right).toBeLessThanOrEqual(
        track.getBoundingClientRect().right + 1
      )
      active.focus()
      expect(getComputedStyle(track).maskImage).toBe('none')
    })
