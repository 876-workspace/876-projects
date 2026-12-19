import { expect, test } from '@playwright/test'

import { gallerySection } from './support'
import { signedInTest } from './signed-in'

/**
 * Phase 7: the install card, the update toast and the offline banner. Run
 * the web server with NEXT_PUBLIC_PWA_TEST=1 for the worker test, so the
 * worker registers in development too.
 */
test.describe('install and update', () => {
  test('the theme colour follows the colour scheme', async ({ page }) => {
    await page.goto('/login')
    await expect(
      page.locator('meta[name="theme-color"][media*="dark"]')
    ).toHaveAttribute('content', '#111214')
  })

  test('the gallery shows the install card and the update toast', async ({
    page,
  }, testInfo) => {
    await page.goto(gallerySection('pwa'))
    await expect(
      page.locator('[data-slot="install-hint"][data-platform="android"]')
    ).toBeVisible()
    await expect(
      page.locator('[data-slot="install-hint"][data-platform="ios"]')
    ).toContainText('Tap Share')
    await page
      .getByRole('button', { name: 'Show update toast', exact: true })
      .click()
    const toast = page.getByText('Update available')
    await expect(toast).toBeVisible()
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible()
    await page.screenshot({
      path: testInfo.outputPath(`pwa-gallery-${testInfo.project.name}.png`),
      fullPage: true,
    })
  })

  test('a new worker waits for Reload instead of reloading the page', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'worker routing uses Chromium')
    await page.goto('/login')
    await page.waitForFunction(async () => {
      await navigator.serviceWorker.ready
      return navigator.serviceWorker.controller !== null
    })
    // Serve a changed worker script, as a deploy would.
    await context.route('**/sw.js', async (route) => {
      const response = await route.fetch()
      await route.fulfill({
        response,
        body: `${await response.text()}\n// next build`,
      })
    })
    await page.evaluate(() => {
      ;(window as Window & { __marker?: boolean }).__marker = true
    })
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration()
      await registration?.update()
    })
    await expect(page.getByText('Update available')).toBeVisible({
      timeout: 30_000,
    })
    // Still the same document: nothing reloaded on its own.
    expect(
      await page.evaluate(
        () => (window as Window & { __marker?: boolean }).__marker
      )
    ).toBe(true)
    await page.getByRole('button', { name: 'Reload' }).click()
    await page.waitForFunction(
      () => !(window as Window & { __marker?: boolean }).__marker
    )
  })
})

signedInTest.describe('offline', () => {
  signedInTest(
    'a dropped connection shows the banner and does not reload',
    async ({ page, context }, testInfo) => {
      await page.goto('/issues')
      await page.evaluate(() => {
        ;(window as Window & { __marker?: boolean }).__marker = true
      })
      await context.setOffline(true)
      const banner = page.locator('[data-slot="offline-banner"]')
      await expect(banner).toContainText('You’re offline.')
      await page.screenshot({
        path: testInfo.outputPath(
          `offline-banner-${testInfo.project.name}.png`
        ),
      })
      await context.setOffline(false)
      await expect(banner).toContainText('Back online.')
      expect(
        await page.evaluate(
          () => (window as Window & { __marker?: boolean }).__marker
        )
      ).toBe(true)
    }
  )
})
