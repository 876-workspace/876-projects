import { expect, test, type Locator, type Page } from '@playwright/test'

import {
  checkAdaptivePage,
  expectReducedMotionRespected,
  GALLERY,
} from './support'

/** The shell fixtures of the gallery's `shell` section (Phase 4). */
const FIXTURES = [
  'root-list',
  'root-page',
  'pushed-list',
  'record',
  'form',
  'settings',
] as const

function fixture(name: string, query = '') {
  return `${GALLERY}?section=shell&fixture=${name}${query}`
}

function isPhone(projectName: string) {
  return projectName.startsWith('projects-phone')
}

async function box(locator: Locator) {
  const rect = await locator.boundingBox()
  if (!rect) throw new Error('element is not rendered')
  return rect
}

async function safeAreaTop(page: Page): Promise<number> {
  return page.evaluate(() => {
    const probe = document.createElement('div')
    probe.style.paddingTop = 'env(safe-area-inset-top, 0px)'
    document.body.append(probe)
    const value = parseFloat(getComputedStyle(probe).paddingTop)
    probe.remove()
    return value
  })
}

async function cssLength(page: Page, token: string): Promise<number> {
  return page.evaluate((name) => {
    const probe = document.createElement('div')
    probe.style.height = `var(${name})`
    document.body.append(probe)
    const value = probe.getBoundingClientRect().height
    probe.remove()
    return value
  }, token)
}

test.describe('phone shell', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(!isPhone(testInfo.project.name), 'the top bar is phone-only')
  })

  test('the server HTML already holds the top bar', async ({ request }) => {
    const response = await request.get(fixture('root-list'))
    const html = await response.text()
    expect(html).toContain('data-slot="topbar"')
    expect(html).toMatch(/data-slot="topbar-space"[^>]*data-topbar="root-list"/)
  })

  test('back, title and actions share one row and equal gutters', async ({
    page,
  }) => {
    await page.goto(fixture('record'))
    const bar = page.locator('[data-slot="topbar"]')
    const back = bar.locator('[data-slot="topbar-back"]')
    const title = bar.locator('[data-slot="topbar-title"]')
    const actions = bar.locator('[data-slot="topbar-actions"]')
    const [b, t, a] = await Promise.all([box(back), box(title), box(actions)])
    expect(Math.abs(b.y - a.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(b.y - t.y)).toBeLessThanOrEqual(1)
    const width = page.viewportSize()!.width
    expect(Math.abs(b.x - (width - (a.x + a.width)))).toBeLessThanOrEqual(1)
  })

  test('the large title sits a title gap under the bar when it reserves a row', async ({
    page,
  }) => {
    await page.goto(fixture('pushed-list'))
    const gap = await cssLength(page, '--console-topbar-title-gap')
    const barBottom =
      (await box(page.locator('[data-slot="topbar"]'))).y +
      (await box(page.locator('[data-slot="topbar"]'))).height
    const heading = await box(page.getByRole('heading', { level: 1 }))
    expect(Math.abs(heading.y - (barBottom + gap))).toBeLessThanOrEqual(1)
  })

  test('the large title sits under the status bar when the bar reserves nothing', async ({
    page,
  }) => {
    await page.goto(fixture('root-page'))
    const gap = await cssLength(page, '--console-topbar-title-gap')
    const top = await safeAreaTop(page)
    const heading = await box(page.getByRole('heading', { level: 1 }))
    expect(Math.abs(heading.y - (top + gap))).toBeLessThanOrEqual(1)
  })

  test('the document scrolls, not main, and the title capsule follows', async ({
    page,
  }) => {
    await page.goto(fixture('root-list'))
    const title = page.locator('[data-slot="topbar-title"]')
    await expect(title).toHaveAttribute('data-visible', 'false')
    await page.mouse.wheel(0, 600)
    await expect
      .poll(() => page.evaluate(() => document.scrollingElement!.scrollTop))
      .toBeGreaterThan(0)
    expect(
      await page.evaluate(() => document.querySelector('main')!.scrollTop)
    ).toBe(0)
    await expect(title).toHaveAttribute('data-visible', 'true')
    await expect(title).toContainText('Issues')
  })

  for (const name of FIXTURES) {
    test(`${name}: one back at most, adaptive checks and screenshots`, async ({
      page,
    }, testInfo) => {
      for (const theme of ['light', 'dark'] as const) {
        await page.goto(fixture(name, `&theme=${theme}`))
        await expect(page.locator('[data-slot="topbar-back"]')).toHaveCount(
          name.startsWith('root') ? 0 : 1
        )
        await checkAdaptivePage(page)
        if (testInfo.project.name === 'projects-phone-ios')
          await expect(page).toHaveScreenshot(`shell-${name}-${theme}.png`)
      }
    })
  }

  for (const more of ['sheet', 'drawer'] as const) {
    test(`More as a ${more}`, async ({ page }, testInfo) => {
      await page.goto(fixture('root-list', `&more=${more}`))
      const panel =
        more === 'drawer'
          ? page.locator('[data-slot="more-drawer"]')
          : page.getByRole('dialog', { name: 'More' })
      await expect(panel).toBeVisible()
      await expect(
        panel.getByRole('navigation', { name: 'More destinations' })
      ).toBeVisible()
      if (testInfo.project.name === 'projects-phone-ios')
        await expect(page).toHaveScreenshot(`shell-more-${more}.png`)
      await page.goBack()
      await expect(panel).toBeHidden()
    })
  }

  test('the dock steps away while More is open', async ({ page }) => {
    await page.goto(fixture('root-list', '&more=sheet'))
    await expect(page.locator('[data-slot="mobile-dock"]')).toHaveAttribute(
      'data-hidden',
      'true'
    )
  })

  test('lite drops the blur', async ({ page }) => {
    await page.goto(fixture('record', '&perf=lite'))
    const filter = await page
      .locator('[data-slot="topbar-back"]')
      .evaluate((element) => getComputedStyle(element).backdropFilter)
    expect(filter === 'none' || filter === '').toBe(true)
  })

  test('reduced motion fades only', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(fixture('root-list', '&more=sheet'))
    await expectReducedMotionRespected(page)
  })
})

test.describe('desktop shell', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(isPhone(testInfo.project.name), 'desktop only')
  })

  test('draws no phone chrome', async ({ page }) => {
    await page.goto(fixture('record'))
    await expect(page.locator('[data-slot="topbar"]')).toBeHidden()
    await expect(page.locator('[data-slot="mobile-dock"]')).toBeHidden()
    await checkAdaptivePage(page)
  })
})
