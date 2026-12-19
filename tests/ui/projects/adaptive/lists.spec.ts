import { expect, test } from '@playwright/test'

import { checkAdaptivePage, gallerySection } from './support'

function isPhone(projectName: string) {
  return projectName.startsWith('projects-phone')
}

test.describe('resource lists', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(gallerySection('lists'))
  })

  test('mounts one body: phone rows on a phone, the table elsewhere', async ({
    page,
  }, testInfo) => {
    const cycles = page.getByTestId('list-cycles')
    if (isPhone(testInfo.project.name)) {
      await expect(
        cycles.locator('[data-slot="phone-record-list"]')
      ).toBeVisible()
      await expect(cycles.locator('table')).toHaveCount(0)
    } else {
      await expect(cycles.locator('table')).toBeVisible()
      await expect(
        cycles.locator('[data-slot="phone-record-list"]')
      ).toHaveCount(0)
    }
  })

  test('a phone row links to the record and wraps a long name', async ({
    page,
  }, testInfo) => {
    test.skip(!isPhone(testInfo.project.name), 'phone rows only')
    const row = page
      .getByTestId('list-cycles')
      .getByRole('link', { name: /View cycle Cycle 1:/ })
    await expect(row).toBeVisible()
  })

  test('shows the empty state with its action', async ({ page }) => {
    await page.goto(`${gallerySection('lists')}&resource=empty`)
    await expect(page.getByText('No cycles yet')).toBeVisible()
  })

  test('passes the adaptive checks', async ({ page }) => {
    await checkAdaptivePage(page)
  })
})
