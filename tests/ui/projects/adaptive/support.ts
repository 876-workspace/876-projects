import { expect, type Page } from '@playwright/test'

import { expectNoAccessibilityViolations } from '../../support/accessibility'

/** The gallery of the adaptive layer; development only, no sign-in. */
export const GALLERY = '/dev/adaptive'

export function gallerySection(section: string) {
  return `${GALLERY}?section=${section}`
}

/**
 * The checks every adaptive page and gallery section must pass: no sideways
 * scroll and no axe violations. Call it on phone and desktop projects, in
 * light and dark.
 */
export async function checkAdaptivePage(
  page: Page,
  opts: { axe?: boolean } = {}
) {
  await expectNoHorizontalOverflow(page)
  if (opts.axe !== false) await expectNoAccessibilityViolations(page)
}

export async function expectNoHorizontalOverflow(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth, 'page scrolls sideways').toBeLessThanOrEqual(clientWidth)
}

/** With reduced motion, no CSS animation or transition runs longer than 1 ms. */
export async function expectReducedMotionRespected(page: Page) {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const long = await page.evaluate(() =>
    document
      .getAnimations()
      .map((animation) => {
        const timing = animation.effect?.getComputedTiming()
        const duration = Number(timing?.duration ?? 0)
        return {
          name: (animation as CSSAnimation).animationName ?? 'transition',
          duration,
        }
      })
      .filter((animation) => animation.duration > 1)
  )
  expect(long, 'animations still run with reduced motion').toEqual([])
}

/** At 200% root text size, chrome text is not clipped and nothing overflows. */
export async function expectTextZoomHolds(page: Page) {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%'
  })
  await expectNoHorizontalOverflow(page)
  const clipped = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('[data-slot]'))
      .filter((element) => {
        const style = getComputedStyle(element)
        if (style.overflow !== 'hidden' && style.textOverflow !== 'ellipsis')
          return false
        if (style.whiteSpace === 'nowrap' && style.textOverflow === 'ellipsis')
          return false
        return element.scrollHeight > element.clientHeight + 1
      })
      .map((element) => element.dataset.slot)
  )
  expect(clipped, 'chrome clips text at 200%').toEqual([])
  await page.evaluate(() => {
    document.documentElement.style.fontSize = ''
  })
}

/** Collects hydration warnings and errors from the browser console. */
export function collectHydrationWarnings(page: Page): string[] {
  const messages: string[] = []
  page.on('console', (message) => {
    const text = message.text()
    if (/hydrat/i.test(text)) messages.push(text)
  })
  return messages
}
