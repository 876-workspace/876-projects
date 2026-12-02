import '@testing-library/jest-dom/vitest'
import '@/app/globals.css'
import { cleanup, render, screen, within } from '@testing-library/react'
import { page } from 'vitest/browser'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { catalogFixture } from '../docs-catalog-fixtures.js'
import { DocsHubData } from './docs-hub-data.js'

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  docsReadiness: vi.fn(),
  catalog: vi.fn(),
  gaps: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: {
      list: mocks.list,
      docsReadiness: mocks.docsReadiness,
    },
    docs: {
      catalog: mocks.catalog,
      gaps: mocks.gaps,
    },
  },
}))

function emptyCatalog(id: string, name: string) {
  return catalogFixture({
    project: { id, key: id, name, description: 'Internal work description' },
    products: [],
    projectSets: [],
  })
}

const MATRIX = [
  { label: 'desktop-light', width: 1280, height: 800, dark: false },
  { label: 'desktop-dark', width: 1280, height: 800, dark: true },
  { label: 'phone-light', width: 390, height: 844, dark: false },
  { label: 'phone-dark', width: 390, height: 844, dark: true },
] as const

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue({
    data: {
      data: [{ id: 'prj_1' }, { id: 'prj_2' }, { id: 'prj_3' }],
      has_more: false,
    },
    error: null,
  })
  mocks.catalog.mockImplementation(async (_org: string, id: string) => ({
    data:
      id === 'prj_1'
        ? catalogFixture()
        : id === 'prj_2'
          ? emptyCatalog('prj_2', 'Billing')
          : emptyCatalog('prj_3', 'Fresh App'),
    error: null,
  }))
  mocks.gaps.mockImplementation(async (_org: string, id: string) => ({
    data:
      id === 'prj_2'
        ? {
            depth: 'standard',
            totals: { missing: 3, stub: 1, stale: 0, incomplete: 0, ok: 0 },
            unbound: [],
            gaps: [],
            templates: {},
            hasMore: false,
            nextCursor: null,
          }
        : {
            depth: 'standard',
            totals: { missing: 0, stub: 0, stale: 0, incomplete: 0, ok: 0 },
            unbound: [],
            gaps: [],
            templates: {},
            hasMore: false,
            nextCursor: null,
          },
    error: null,
  }))
  mocks.docsReadiness.mockResolvedValue({
    data: {
      approvalEnabled: false,
      counts: {
        current: 0,
        'awaiting-approval': 0,
        'needs-review': 0,
        incomplete: 0,
        stub: 0,
        stale: 0,
      },
      rows: [],
    },
    error: null,
  })
})

afterEach(() => {
  cleanup()
  document.documentElement.classList.remove('dark')
  document.documentElement.style.colorScheme = ''
})

describe('Docs hub in Chromium (desktop & phone, light & dark)', () => {
  it.each(MATRIX)(
    'renders full and empty projects in $label with zero maintainer text for readers and no overflow',
    async ({ width, height, dark }) => {
      await page.viewport(width, height)
      document.documentElement.classList.toggle('dark', dark)
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light'

      const readerHub = await DocsHubData({
        orgId: 'org_1',
        canMaintain: false,
      })
      render(
        <main className="bg-frame text-fg flex min-h-screen flex-col gap-[var(--console-page-gap)] p-4 sm:p-6">
          <h1 className="text-fg text-[22px] font-semibold tracking-tight">
            Docs
          </h1>
          {readerHub}
        </main>
      )

      const headings = screen.getAllByRole('heading', { level: 2 })
      expect(headings.map((el) => el.textContent)).toEqual([
        'PROJ',
        'Billing',
        'Fresh App',
      ])

      const billing = screen
        .getByRole('heading', { level: 2, name: 'Billing' })
        .closest('section')!
      expect(within(billing).getByText('No pages yet')).toBeVisible()
      expect(within(billing).queryByText(/Missing:/i)).toBeNull()
      expect(within(billing).queryByRole('link', { name: 'Maintain' })).toBeNull()
      expect(within(billing).queryByRole('link', { name: 'Create page' })).toBeNull()
      expect(within(billing).queryByRole('heading', { name: 'Start here' })).toBeNull()
      expect(within(billing).queryByRole('heading', { name: 'Reference' })).toBeNull()
      expect(within(billing).queryByText('Internal work description')).toBeNull()
      expect(mocks.gaps).not.toHaveBeenCalled()
      expect(mocks.docsReadiness).not.toHaveBeenCalled()

      // Visible geometry and zero horizontal overflow on desktop and phone.
      expect(billing.getBoundingClientRect().height).toBeGreaterThan(0)
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        window.innerWidth
      )

      // Light and dark themes apply distinct visible foreground vs background colors.
      const mainEl = document.querySelector('main')!
      const bg = getComputedStyle(mainEl).backgroundColor
      const fg = getComputedStyle(
        screen.getByRole('heading', { level: 1, name: 'Docs' })
      ).color
      expect(bg).not.toBe(fg)

      // Maintainer view renders missing summary and links without overflow.
      cleanup()
      const maintainerHub = await DocsHubData({
        orgId: 'org_1',
        canMaintain: true,
      })
      render(
        <main className="bg-frame text-fg flex min-h-screen flex-col gap-[var(--console-page-gap)] p-4 sm:p-6">
          <h1 className="text-fg text-[22px] font-semibold tracking-tight">
            Docs
          </h1>
          {maintainerHub}
        </main>
      )
      const maintainerBilling = screen
        .getByRole('heading', { level: 2, name: 'Billing' })
        .closest('section')!
      expect(within(maintainerBilling).getByText('No pages yet')).toBeVisible()
      expect(
        within(maintainerBilling).getByText(
          'Missing: 3 missing pages, 1 stub.'
        )
      ).toBeVisible()
      expect(
        within(maintainerBilling).getByRole('link', { name: 'Maintain' })
      ).toBeVisible()
      expect(
        within(maintainerBilling).getByRole('link', { name: 'Create page' })
      ).toBeVisible()
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        window.innerWidth
      )
    }
  )
})
