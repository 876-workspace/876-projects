import { expect, test, type Page } from '@playwright/test'

import { checkAdaptivePage, gallerySection } from './support'

const views = gallerySection('views')
/** `priority` is `urgent`, as the filter parameter carries it. */
const urgent = Buffer.from(
  JSON.stringify({
    logic: 'and',
    conditions: [
      { field: 'priority', operator: 'is-any-of', value: ['urgent'] },
    ],
  })
).toString('base64url')

const gallery = (page: Page) => page.getByTestId('gallery-views')
const heading = (page: Page) => gallery(page).getByRole('heading', { level: 1 })

test.describe('views', () => {
  test('creates a view from the current filters', async ({ page }) => {
    await page.goto(`${views}&filter=${urgent}`)
    await page.getByRole('button', { name: 'Save as view' }).click()
    await page.getByLabel('View name').fill('My urgent work')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(heading(page)).toHaveText('My urgent work')
    await expect(page).toHaveURL(/view=saved%3Anew_1/)
    await expect(page).not.toHaveURL(/filter=/)
  })

  test('edits a saved view', async ({ page }) => {
    await page.goto(`${views}&view=saved%3Amine`)
    await page.getByRole('button', { name: /change view/ }).click()
    await page.getByRole('button', { name: 'Edit filters' }).click()
    await page.getByLabel('View name').fill('Renamed view')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(heading(page)).toHaveText('Renamed view')
  })

  test('discards unsaved changes', async ({ page }) => {
    await page.goto(`${views}&view=saved%3Amine&filter=${urgent}`)
    await page.getByRole('button', { name: 'Discard' }).click()
    await expect(page).not.toHaveURL(/filter=/)
    await expect(heading(page)).toHaveText('High priority this month')
    await expect(page.getByRole('button', { name: 'Discard' })).toHaveCount(0)
  })

  test('changes view with the keyboard only', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name.startsWith('projects-phone'), 'keyboard')
    await page.goto(views)
    const trigger = page.getByRole('button', { name: /change view/ })
    await trigger.focus()
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('Search views')).toBeFocused()
    await page.keyboard.type('high priority')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    await expect(heading(page)).toHaveText('High priority this month')

    await trigger.focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('Escape')
    await expect(trigger).toBeFocused()
  })

  test('every state holds the page rules', async ({ page }) => {
    for (const query of [
      '',
      `&filter=${urgent}`,
      '&view=saved%3Ashared',
      '&saved=off',
      '&manage=1',
    ]) {
      await page.goto(`${views}${query}`)
      await expect(gallery(page)).toBeVisible()
      await checkAdaptivePage(page)
    }
  })
})
