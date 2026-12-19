import { expect, test } from '@playwright/test'

import {
  checkAdaptivePage,
  expectReducedMotionRespected,
  gallerySection,
} from './support'

const actions = gallerySection('actions')

function isPhone(projectName: string) {
  return projectName.startsWith('projects-phone')
}

test.describe('page actions', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(actions)
    await expect(page.getByTestId('gallery-actions')).toBeVisible()
  })

  test('places actions for the size class', async ({ page }, testInfo) => {
    const row = page.locator('[data-slot="page-header-actions"]')
    const capsule = page.locator('[data-slot="topbar-actions"]')
    if (isPhone(testInfo.project.name)) {
      await expect(row).toHaveCount(0)
      await expect(capsule).toBeVisible()
      await expect(
        capsule
          .locator('a, button')
          .evaluateAll((elements) =>
            elements.map((element) => element.getAttribute('aria-label'))
          )
      ).resolves.toEqual(['More actions', 'Add'])
    } else {
      await expect(capsule).toBeHidden()
      await expect(row.getByRole('button', { name: 'Share' })).toBeVisible()
      await expect(row.getByRole('button', { name: 'Filters' })).toBeVisible()
      await expect(row.getByRole('button', { name: 'Add' })).toBeVisible()
    }
    await checkAdaptivePage(page)
  })

  test('runs a command and opens an overlay from the menu', async ({
    page,
  }) => {
    await page.getByRole('button', { name: 'More actions' }).click()
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await expect(menu.getByRole('separator')).toHaveCount(2)
    await expect(menu.getByRole('menuitem', { name: /Import/ })).toContainText(
      'Coming soon'
    )
    await menu.getByRole('menuitem', { name: 'Archive' }).click()
    await expect(page.getByTestId('action-last')).toHaveText('Archive')

    await page.getByRole('button', { name: 'More actions' }).click()
    await page.getByRole('menuitem', { name: 'Delete' }).click()
    await expect(page.getByRole('alertdialog')).toContainText(
      'Delete these fixtures?'
    )
  })

  test('the menu rows are tall enough to touch', async ({ page }, testInfo) => {
    test.skip(!isPhone(testInfo.project.name), 'touch rows are phone-only')
    await page.getByRole('button', { name: 'More actions' }).click()
    const heights = await page
      .getByRole('menuitem')
      .evaluateAll((items) =>
        items.map((item) => item.getBoundingClientRect().height)
      )
    for (const height of heights) expect(height).toBeGreaterThanOrEqual(44)
  })

  test('reduced motion fades only', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.getByRole('button', { name: 'More actions' }).click()
    await expectReducedMotionRespected(page)
  })

  test('dark theme passes the adaptive checks', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await checkAdaptivePage(page)
  })

  for (const header of ['issues', 'goals'] as const) {
    test(`screenshot: ${header} header`, async ({ page }, testInfo) => {
      test.skip(
        !['projects-phone-ios', 'projects-desktop-chromium'].includes(
          testInfo.project.name
        ),
        'screenshots run on one phone and one desktop project'
      )
      await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
      await page.getByTestId(`header-${header}`).click()
      await expect(page).toHaveScreenshot(`actions-${header}.png`, {
        animations: 'disabled',
      })
    })
  }
})
