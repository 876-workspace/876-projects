import '@testing-library/jest-dom/vitest'
import '@/app/globals.css'
import { cleanup, render, screen, within } from '@testing-library/react'
import { page } from 'vitest/browser'
import { afterEach, describe, expect, it } from 'vitest'

import { DocsPublicationList } from './docs-publication-list.js'

const MATRIX = [
  { label: 'desktop-light', width: 1280, height: 800, dark: false },
  { label: 'desktop-dark', width: 1280, height: 800, dark: true },
  { label: 'phone-light', width: 390, height: 844, dark: false },
  { label: 'phone-dark', width: 390, height: 844, dark: true },
] as const

afterEach(() => {
  cleanup()
  document.documentElement.classList.remove('dark')
  document.documentElement.style.colorScheme = ''
})

describe('Docs landing in Chromium (desktop & phone, light & dark)', () => {
  it.each(MATRIX)(
    'lists written and missing publications in $label with no overflow',
    async ({ width, height, dark }) => {
      await page.viewport(width, height)
      document.documentElement.classList.toggle('dark', dark)
      document.documentElement.style.colorScheme = dark ? 'dark' : 'light'

      render(
        <main className="bg-frame text-fg flex min-h-screen flex-col gap-[var(--console-page-gap)] p-4 sm:p-6">
          <h1 className="text-fg text-[22px] font-semibold tracking-tight">
            876 Projects
          </h1>
          <DocsPublicationList
            cards={[
              {
                state: 'written',
                key: 'dpbk_api',
                title: '876 Projects API reference',
                kindLabel: 'API reference',
                href: '/projects/prj_1/docs/876-projects-api-reference',
                pageCount: 12,
                updatedAt: 1766150000,
                visibility: 'customer',
              },
              {
                state: 'missing',
                key: 'missing:error-reference',
                title: '876 Projects Error reference',
                kindLabel: 'Error reference',
                reason: 'The project has 40 error codes.',
              },
            ]}
          />
        </main>
      )

      const list = screen.getByRole('list', { name: 'Publications' })
      const [written, missing] = within(list).getAllByRole('listitem')
      expect(
        within(written!).getByRole('link', {
          name: '876 Projects API reference',
        })
      ).toBeVisible()
      expect(within(missing!).getByText('Not written yet')).toBeVisible()
      expect(within(missing!).queryByRole('link')).toBeNull()
      expect(missing!.getBoundingClientRect().height).toBeGreaterThan(0)
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(
        window.innerWidth
      )
    }
  )
})
