import { expect, test, type Page } from '@playwright/test'

import {
  checkAdaptivePage,
  expectNoHorizontalOverflow,
  gallerySection,
} from './support'
import { signedInTest } from './signed-in'

/** A record fixture page from the gallery's `records` section (Phase 5). */
function record(name: string, query = '') {
  return `${gallerySection('records')}&record=${name}${query}`
}

function isPhone(projectName: string) {
  return projectName.startsWith('projects-phone')
}

const MENU_TRIGGER =
  '[data-slot="topbar-actions"] button[aria-label="More actions"]'

async function padX(page: Page) {
  return page.evaluate(() =>
    parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(
        '--console-page-pad-left'
      )
    )
  )
}

test.describe('record pages on a phone', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(!isPhone(testInfo.project.name), 'the hero is compact only')
  })

  test('has no position line, and the hero lies within the page gutter', async ({
    page,
  }) => {
    await page.goto(record('long-title'))
    await expect(page.getByText(/\d+ of \d+ in /)).toHaveCount(0)
    const gutter = await padX(page)
    const width = page.viewportSize()!.width
    for (const slot of [
      '.ds-record-hero-title',
      '[data-slot="record-hero-meta"]',
    ]) {
      const box = (await page.locator(slot).boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(gutter - 0.5)
      expect(box.x + box.width).toBeLessThanOrEqual(width - gutter + 0.5)
    }
    await page.goto(record('archived'))
    const status = (await page
      .locator('[data-slot="record-hero-status"]')
      .boundingBox())!
    expect(status.x).toBeGreaterThanOrEqual(gutter - 0.5)
  })

  test('does not scroll sideways at 320 wide', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 700 })
    for (const name of ['long-title', 'project', 'archived'])
      await page.goto(record(name)).then(() => expectNoHorizontalOverflow(page))
  })

  test('tabs stick under the top bar after scrolling 600px', async ({
    page,
  }) => {
    await page.goto(record('issue'))
    const tabs = page.locator('[data-slot="record-tabs"]')
    await expect(tabs).toHaveAttribute('data-stuck', 'false')
    await page.mouse.wheel(0, 600)
    await expect(tabs).toHaveAttribute('data-stuck', 'true')
    const bar = (await page.locator('[data-slot="topbar"]').boundingBox())!
    const box = (await tabs.boundingBox())!
    expect(Math.abs(box.y - (bar.y + bar.height))).toBeLessThanOrEqual(2)
  })

  test('the menu opens from the actions capsule, grouped, with icons', async ({
    page,
  }) => {
    await page.goto(record('issue'))
    const trigger = page.locator(MENU_TRIGGER)
    await trigger.click()
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    const triggerBox = (await trigger.boundingBox())!
    const menuBox = (await menu.boundingBox())!
    expect(menuBox.y).toBeGreaterThanOrEqual(
      triggerBox.y + triggerBox.height - 2
    )
    const items = menu.getByRole('menuitem')
    const labels = await items.allTextContents()
    expect(labels.at(-1)).toBe('Delete')
    for (const item of await items.all())
      await expect(item.locator('svg').first()).toBeVisible()

    await page.keyboard.press('Escape')
    await expect(menu).toBeHidden()
    await trigger.click()
    await expect(menu).toBeVisible()
    await page.goBack()
    await expect(menu).toBeHidden()
    await expect(page.locator('[data-slot="record-hero"]')).toBeVisible()
  })

  test('the title capsule shows the name only after the hero scrolls out', async ({
    page,
  }) => {
    await page.goto(record('issue'))
    const title = page.locator('[data-slot="topbar-title"]')
    await expect(title).toHaveAttribute('data-visible', 'false')
    await page.mouse.wheel(0, 400)
    await expect(title).toHaveAttribute('data-visible', 'true')
    await expect(title).toContainText('Verify the release checklist')
  })

  test('quick actions show at most four and none is destructive', async ({
    page,
  }) => {
    await page.goto(record('issue'))
    const quick = page.getByRole('group', { name: 'Quick actions' })
    await expect(quick).toBeVisible()
    const labels = await quick
      .locator('.ds-record-quick-label')
      .allTextContents()
    expect(labels.length).toBeLessThanOrEqual(4)
    expect(labels).not.toContain('Delete')
  })

  test('the form keeps Save above the keyboard and asks before leaving', async ({
    page,
  }) => {
    await page.goto(record('form'))
    const save = page.locator('[data-slot="form-save"]')
    await expect(save).toBeVisible()
    const field = page.getByLabel('Title')
    await field.click()
    await expect(page.locator('html')).toHaveAttribute(
      'data-form-focus',
      'true'
    )
    await expect(page.locator('[data-slot="mobile-dock"]')).toHaveAttribute(
      'data-hidden',
      'true'
    )
    await field.fill('')
    await save.click()
    await expect(page.getByRole('alert')).toHaveText('Title is required.')
    await expect(field).toBeFocused()
    await page.locator('[data-slot="form-cancel"]').click()
    await expect(page.getByText('Discard changes?')).toBeVisible()
    await page.getByRole('button', { name: 'Keep editing' }).click()
    await expect(page.getByText('Discard changes?')).toBeHidden()
    await expect(page).toHaveURL(/record=form/)
  })
})

test.describe('record pages everywhere', () => {
  test('a viewer without edit access gets no Edit and no menu', async ({
    page,
  }, testInfo) => {
    await page.goto(record('viewer'))
    const trigger = isPhone(testInfo.project.name)
      ? page.locator(MENU_TRIGGER)
      : page
          .locator('[data-slot="record-header"]')
          .getByRole('button', { name: 'More actions' })
    await expect(trigger).toHaveCount(0)
    await expect(page.getByRole('link', { name: 'Edit' })).toHaveCount(0)
  })

  test('desktop keeps the header, actions and tabs without the position line', async ({
    page,
  }, testInfo) => {
    test.skip(isPhone(testInfo.project.name), 'desktop layout')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(record('issue'))
    const header = page.locator('[data-slot="record-header"]')
    await expect(header.getByRole('heading', { level: 1 })).toHaveText(
      'Verify the release checklist'
    )
    await expect(header.getByRole('link', { name: 'Edit' })).toBeVisible()
    await expect(page.locator('[data-slot="record-tabs"]')).toBeVisible()
    await expect(
      page.getByRole('group', { name: 'Quick actions' })
    ).toHaveCount(0)
    await expect(page.getByText(/\d+ of \d+ in /)).toHaveCount(0)
  })

  for (const theme of ['light', 'dark'] as const)
    test(`the records gallery passes the adaptive checks (${theme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: theme })
      for (const name of ['issue', 'archived', 'project', 'form']) {
        await page.goto(record(name))
        await checkAdaptivePage(page)
      }
    })
})

signedInTest.describe('signed-in records (D14)', () => {
  signedInTest(
    'an issue keeps its header while its tabs change',
    async ({ page }) => {
      await page.goto('/issues')
      await page
        .locator('[data-slot="phone-record-row"], tbody a[href^="/issues/"]')
        .first()
        .click()
      const header = page.locator('[data-slot="record-header"]')
      await header.evaluate((element) => element.setAttribute('data-kept', ''))
      const files = page
        .locator('[data-slot="record-tabs"]')
        .getByRole('link', { name: 'Files' })
      await files.click()
      await expect(page).toHaveURL(/\/issues\/[^/]+\/files/)
      await expect(header).toHaveAttribute('data-kept', '')
      await expect(files).toBeFocused()
      await checkAdaptivePage(page)
    }
  )

  signedInTest(
    'a missing issue says so and leads back to the list',
    async ({ page }) => {
      await page.goto('/issues/NOPE-999999')
      await expect(
        page.getByRole('heading', { level: 1, name: 'Issue not found' })
      ).toBeVisible()
      await expect(
        page.getByRole('link', { name: 'Back to issues' })
      ).toHaveAttribute('href', '/issues')
      await checkAdaptivePage(page)
    }
  )
})
