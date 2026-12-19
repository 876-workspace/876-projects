import { expect, test, type Page } from '@playwright/test'

import {
  checkAdaptivePage,
  expectReducedMotionRespected,
  gallerySection,
} from './support'

const overlays = gallerySection('overlays')

const INTENTS = [
  'menu',
  'confirm',
  'quick-edit',
  'form',
  'inspector',
  'picker',
] as const

function isPhone(projectName: string) {
  return projectName.startsWith('projects-phone')
}

async function openIntent(page: Page, intent: string) {
  await page.getByTestId(`open-${intent}`).click()
  const overlay = page.locator(`[data-overlay-id="gallery.${intent}"]`)
  await expect(overlay).toBeVisible()
  return overlay
}

test.describe('overlays', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(overlays)
    await expect(page.getByTestId('gallery-overlays')).toBeVisible()
  })

  test('O7: closed overlays render nothing', async ({ page }) => {
    await expect(
      page.locator('[data-slot^="overlay"]:not([data-slot="overlay-trigger"])')
    ).toHaveCount(0)
    await checkAdaptivePage(page)
  })

  test('O1: back closes the open overlay and keeps the page', async ({
    page,
  }) => {
    const url = page.url()
    await openIntent(page, 'inspector')
    await page.goBack()
    await expect(
      page.locator('[data-overlay-id="gallery.inspector"]')
    ).toHaveCount(0)
    expect(page.url()).toBe(url)
    await expect(page.getByTestId('gallery-overlays')).toBeVisible()
  })

  test('O1: closing in the UI pops its own entry', async ({ page }) => {
    await page.goto(gallerySection('environment'))
    await page.goto(overlays)
    await openIntent(page, 'inspector')
    await page.getByRole('button', { name: 'Close' }).click()
    await expect(
      page.locator('[data-overlay-id="gallery.inspector"]')
    ).toHaveCount(0)
    await page.goBack()
    await expect(page).toHaveURL(/section=environment/)
    await page.goForward()
    await expect(page).toHaveURL(/section=overlays/)
    await expect(
      page.locator('[data-overlay-id="gallery.inspector"]')
    ).toHaveCount(0)
  })

  test('O1: a link inside a sheet navigates, and back returns with it closed', async ({
    page,
  }) => {
    await openIntent(page, 'link')
    await page.getByTestId('sheet-link').click()
    await expect(page).toHaveURL(/section=environment/)
    await page.goBack()
    await expect(page).toHaveURL(/section=overlays/)
    await expect(page.locator('[data-overlay-id="gallery.link"]')).toHaveCount(
      0
    )
  })

  test('O2: focus moves in and returns to the trigger', async ({
    page,
  }, testInfo) => {
    const trigger = page.getByTestId('open-confirm')
    await openIntent(page, 'confirm')
    await expect(
      page.locator('[data-overlay-id="gallery.confirm"]')
    ).toContainText('Delete this view?')
    const focusInside = await page.evaluate(() =>
      Boolean(document.activeElement?.closest('[data-overlay-id]'))
    )
    expect(focusInside).toBe(true)
    if (!isPhone(testInfo.project.name)) {
      await page.keyboard.press('Escape')
    } else {
      await page.getByRole('button', { name: 'Cancel' }).click()
    }
    await expect(
      page.locator('[data-overlay-id="gallery.confirm"]')
    ).toHaveCount(0)
    await expect(trigger).toBeFocused()
  })

  test('O5: a sheet closes when dragged below its lowest detent', async ({
    page,
  }, testInfo) => {
    test.skip(!isPhone(testInfo.project.name), 'sheets are phone-only')
    const sheet = await openIntent(page, 'inspector')
    const grabber = sheet.locator('[data-slot="overlay-grabber"]')
    const box = await grabber.boundingBox()
    if (!box) throw new Error('no grabber')
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x, y + 300, { steps: 12 })
    await page.mouse.move(x, y + 700, { steps: 12 })
    await page.mouse.up()
    await expect(
      page.locator('[data-overlay-id="gallery.inspector"]')
    ).toHaveCount(0)
  })

  test('O9: reduced motion fades only', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await openIntent(page, 'inspector')
    await expectReducedMotionRespected(page)
  })

  for (const intent of INTENTS) {
    test(`screenshot: ${intent}`, async ({ page }, testInfo) => {
      test.skip(
        !['projects-phone-ios', 'projects-desktop-chromium'].includes(
          testInfo.project.name
        ),
        'screenshots run on one phone and one desktop project'
      )
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
      await openIntent(page, intent)
      await expect(page).toHaveScreenshot(`overlay-${intent}.png`, {
        animations: 'disabled',
      })
      await checkAdaptivePage(page)
    })
  }
})
