import { expect, test } from '@playwright/test'

import {
  checkAdaptivePage,
  collectHydrationWarnings,
  expectNoHorizontalOverflow,
  gallerySection,
} from './support'

const environment = gallerySection('environment')

test.describe('environment detection', () => {
  test('the server HTML already carries the size class', async ({
    page,
    request,
  }, testInfo) => {
    const userAgent = await page.evaluate(() => navigator.userAgent)
    const response = await request.get(environment, {
      headers: { 'user-agent': userAgent },
    })
    const html = await response.text()
    const phone = testInfo.project.name.startsWith('projects-phone')
    expect(html).toContain(`data-env-size="${phone ? 'compact' : 'expanded'}"`)
  })

  test('html carries the environment after load', async ({
    page,
  }, testInfo) => {
    const hydration = collectHydrationWarnings(page)
    await page.goto(environment)
    const phone = testInfo.project.name.startsWith('projects-phone')
    const html = page.locator('html')
    await expect(html).toHaveAttribute(
      'data-size',
      phone ? 'compact' : 'expanded'
    )
    await expect(html).toHaveAttribute(
      'data-input',
      phone ? 'touch' : 'pointer'
    )
    await expect(html).toHaveAttribute('data-display', 'browser')
    await expect(html).toHaveAttribute('data-perf', /^(full|lite)$/)
    await expect(page.getByTestId('hook-size')).toHaveText(
      phone ? 'compact' : 'expanded'
    )
    expect(hydration).toEqual([])
  })

  test('follows a resize across the phone boundary', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(environment)
    await expect(page.locator('html')).toHaveAttribute('data-size', 'expanded')
    await page.setViewportSize({ width: 800, height: 800 })
    await expect(page.locator('html')).toHaveAttribute('data-size', 'medium')
    await page.setViewportSize({ width: 390, height: 800 })
    await expect(page.locator('html')).toHaveAttribute('data-size', 'compact')
    await expect(page.getByTestId('hook-size')).toHaveText('compact')
  })

  test('does not scroll sideways at 320 px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 })
    await page.goto(environment)
    await expectNoHorizontalOverflow(page)
  })

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`passes the adaptive page checks in ${colorScheme}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme })
      await page.goto(environment)
      await checkAdaptivePage(page)
    })
  }
})
