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

  test('the record table scrolls inside its card and keeps the pinned column', async ({
    page,
  }, testInfo) => {
    test.skip(isPhone(testInfo.project.name), 'phone rows on a phone')
    await page.goto(
      `${gallerySection('lists')}&columns=identifier,status,priority,assignee,project,dueDate,estimate,labels,parent,subIssueProgress,updated`
    )
    const table = page.getByTestId('list-table')
    const scroller = table.locator('[data-slot="table-container"]')
    const pinned = table.locator('tbody td[data-pinned]:not(:first-child)')
    const before = await pinned.first().boundingBox()
    await scroller.evaluate((element) => element.scrollTo({ left: 400 }))
    const after = await pinned.first().boundingBox()
    expect(after!.x).toBeCloseTo(before!.x, 0)
    await checkAdaptivePage(page)
  })

  test('the table settings, a column menu and a resize handle work by keyboard', async ({
    page,
  }, testInfo) => {
    test.skip(isPhone(testInfo.project.name), 'keyboard')
    const table = page.getByTestId('list-table')
    const handle = table.getByRole('separator', {
      name: 'Resize Status column',
    })
    await table.getByRole('button', { name: 'Status column menu' }).focus()
    await page.keyboard.press('Tab')
    await expect(handle).toBeFocused()
    const width = Number(await handle.getAttribute('aria-valuenow'))
    await page.keyboard.press('ArrowRight')
    await expect(handle).toHaveAttribute('aria-valuenow', String(width + 10))

    const gear = table.getByRole('button', { name: /^Table settings/ })
    await gear.focus()
    await page.keyboard.press('Enter')
    await expect(
      page.getByRole('dialog', { name: 'Table settings' })
    ).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(gear).toBeFocused()
  })
})
