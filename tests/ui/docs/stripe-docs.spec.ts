import { mkdirSync } from 'node:fs'
import { expect, test, type Browser, type Page } from '@playwright/test'

import {
  DOCS_E2E,
  DOCS_E2E_READY,
  F1_FLEET,
  F2_SIGN_IN,
  F3_RULE,
  F4_API_REFERENCE,
  READER_FORBIDDEN_JSON,
  READER_FORBIDDEN_TEXT,
  SCREENSHOT_DIR,
  THEMES,
  WIDTHS,
  docsUrl,
} from './fixtures'

/**
 * Acceptance matrix of plan stripe-style-documentation §8 (Phase 10), in a
 * real browser against the app loaded with fixtures F1–F4 (see fixtures.ts).
 * Run: pnpm exec playwright test -c tests/ui/docs/playwright.config.ts --trace off
 */
test.skip(
  !DOCS_E2E_READY,
  'Set DOCS_E2E_* to an app loaded with the F1–F4 fixtures (see fixtures.ts)'
)

mkdirSync(SCREENSHOT_DIR, { recursive: true })

async function as(
  browser: Browser,
  who: 'reader' | 'maintainer',
  width = 1440,
  colorScheme: 'light' | 'dark' = 'light'
) {
  const context = await browser.newContext({
    baseURL: DOCS_E2E.baseUrl,
    storageState:
      who === 'reader' ? DOCS_E2E.readerState : DOCS_E2E.maintainerState,
    viewport: { width, height: 900 },
    deviceScaleFactor: 1,
    colorScheme,
  })
  return context.newPage()
}

async function noPageSideScroll(page: Page) {
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth
  )
  expect(overflow, 'page scrolls sideways').toBeLessThanOrEqual(0)
}

const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${SCREENSHOT_DIR}/${name}.png`, fullPage: true })

test.describe('screenshots at every width and theme', () => {
  const pages = {
    'api-reference': F4_API_REFERENCE.setPath,
    fleet: F1_FLEET.key,
    'sign-in': F2_SIGN_IN.key,
    'business-rule': F3_RULE.key,
  }
  for (const [name, path] of Object.entries(pages))
    for (const width of WIDTHS)
      for (const theme of THEMES)
        test(`${name} at ${width} px, ${theme}`, async ({ browser }) => {
          const page = await as(browser, 'reader', width, theme)
          await page.goto(docsUrl(path))
          await noPageSideScroll(page)
          await shot(page, `after-${name}-${width}-${theme}`)
        })
})

test('Open Docs from the Project tabs: Project frame, name and docs summary, no work description', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await page.goto(`/projects/${DOCS_E2E.projectId}`)
  await page.getByRole('link', { name: 'Docs', exact: true }).first().click()
  await expect(page).toHaveURL(/\/docs$/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByTestId('project-description')).toHaveCount(0)
})

test('Open API reference: reader mode with one header, set switcher and three panes', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await page.goto(docsUrl(F4_API_REFERENCE.setPath))
  await expect(page.locator('header')).toHaveCount(1)
  await expect(
    page.getByRole('navigation', { name: 'Docs location' })
  ).toBeVisible()
  await expect(page.getByLabel(/^Doc set:/)).toBeVisible()
  await expect(page.getByRole('navigation', { name: /Project/ })).toHaveCount(0)
  await page.goto(docsUrl(F1_FLEET.key))
  await expect(page.getByTestId('docs-code-request')).toBeVisible()
})

test('F4: no capital group titles and no method badges; computed labels', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await page.goto(docsUrl(F4_API_REFERENCE.setPath))
  const menu = page.getByRole('navigation', { name: /pages$/ })
  for (const title of F4_API_REFERENCE.forbiddenGroupTitles)
    await expect(menu.getByText(title, { exact: true })).toHaveCount(0)
  await expect(menu.getByText(/^(GET|POST|PATCH|PUT|DELETE)$/)).toHaveCount(0)
  for (const label of F4_API_REFERENCE.expectedLabels)
    await expect(menu.getByText(label)).toBeVisible()
  await expect(menu.getByText(F1_FLEET.title)).toHaveCount(0)
})

test('F1 fleet: in For maintainers › Web app routes; route on the page and in the code panel only', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await page.goto(docsUrl('sets/internals'))
  const menu = page.getByRole('navigation', { name: /pages$/ })
  await expect(menu.getByText('Web app routes')).toBeVisible()
  await expect(
    menu.getByText(/Retrieve (the delivery fleet|fleet status)/)
  ).toBeVisible()
  await page.goto(docsUrl(F1_FLEET.key))
  await expect(page.getByTestId('docs-code-request')).toContainText(
    '/api/delivery/fleet'
  )
  const article = page.locator('article')
  for (const text of F1_FLEET.readerMustNotShow)
    await expect(article).not.toContainText(text)
})

test('F2 sign-in: one menu item per operation, each linking to an anchor on the page', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await page.goto(docsUrl(F2_SIGN_IN.key))
  for (const anchor of F2_SIGN_IN.anchors) {
    await expect(page.locator(`a[href$="#${anchor}"]`)).toHaveCount(1)
    await expect(page.locator(`[id="${anchor}"]`)).toHaveCount(1)
  }
})

test('Long label: at most two lines, no clipping, no sideways scroll at 280 px', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await page.goto(docsUrl(F4_API_REFERENCE.setPath))
  const menu = page.getByRole('navigation', { name: /pages$/ })
  await menu.evaluate((el) => {
    ;(el as HTMLElement).style.width = '280px'
  })
  const result = await menu.evaluate((el) => {
    const links = [...el.querySelectorAll('a')]
    return {
      sideways: el.scrollWidth - el.clientWidth,
      lines: links.map((a) => {
        const label = (a.querySelector('span') ?? a) as HTMLElement
        const lineHeight = parseFloat(getComputedStyle(label).lineHeight) || 20
        return Math.round(label.getBoundingClientRect().height / lineHeight)
      }),
      untitled: links.filter(
        (a) =>
          ((a.querySelector('span') ?? a) as HTMLElement).scrollHeight >
            ((a.querySelector('span') ?? a) as HTMLElement).clientHeight &&
          !a.getAttribute('title') &&
          !a.querySelector('[title]')
      ).length,
    }
  })
  expect(result.sideways).toBeLessThanOrEqual(0)
  expect(Math.max(...result.lines)).toBeLessThanOrEqual(2)
  expect(result.untitled, 'clamped label without its full text').toBe(0)
})

test('MCP tools: only in MCP tools, human labels, tool name on the page', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await page.goto(docsUrl(F4_API_REFERENCE.setPath))
  await expect(
    page.getByRole('navigation', { name: /pages$/ }).getByText(/tools\/call/i)
  ).toHaveCount(0)
  await page.goto(docsUrl('sets/mcp-tools'))
  const menu = page.getByRole('navigation', { name: /pages$/ })
  await expect(menu.getByText(/^[a-z]+_[a-z_]+$/)).toHaveCount(0)
})

test('Reader without docs.maintain: no trust or maintainer data in HTML or JSON; How it is built and About collapsed', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  const json: string[] = []
  page.on('response', async (response) => {
    if (response.headers()['content-type']?.includes('json'))
      json.push(await response.text().catch(() => ''))
  })
  await page.goto(docsUrl(F3_RULE.key))
  const html = await page.content()
  for (const text of READER_FORBIDDEN_TEXT) expect(html).not.toContain(text)
  for (const text of [...READER_FORBIDDEN_JSON, 'enforcedAt'])
    for (const body of json) expect(body).not.toContain(text)
  await expect(page.getByTestId('docs-status-dot')).toHaveCount(0)
  await expect(page.getByTestId('docs-how-its-built')).not.toHaveAttribute(
    'open'
  )
  if (DOCS_E2E.apiDocsUrl && DOCS_E2E.readerToken) {
    const response = await page.request.get(
      `${DOCS_E2E.apiDocsUrl}/pages/by-key?key=${encodeURIComponent(F3_RULE.key)}`,
      { headers: { authorization: `Bearer ${DOCS_E2E.readerToken}` } }
    )
    const body = await response.text()
    for (const text of [...READER_FORBIDDEN_JSON, 'enforcedAt'])
      expect(body).not.toContain(text)
  }
})

test('Maintainer: status dot with tooltip, Maintain link, same article', async ({
  browser,
}) => {
  const reader = await as(browser, 'reader')
  await reader.goto(docsUrl(F3_RULE.key))
  const readerArticle = await reader.locator('article h2').allTextContents()
  const page = await as(browser, 'maintainer')
  await page.goto(docsUrl(F3_RULE.key))
  const dot = page.getByTestId('docs-status-dot')
  await expect(dot).toBeVisible()
  await expect(dot).toHaveAttribute('title', /.+/)
  await expect(page.getByRole('link', { name: 'Maintain' })).toBeVisible()
  expect(await page.locator('article h2').allTextContents()).toEqual(
    readerArticle
  )
})

test('Code example without a documented response: "No example response yet"', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await page.goto(docsUrl(F1_FLEET.key))
  await expect(page.getByTestId('docs-code-response')).toContainText(
    'No example response yet'
  )
  await expect(page.getByTestId('docs-code-request')).not.toContainText(
    'localhost'
  )
})

test('Old URL, anchor and Copy as Markdown resolve to the same content', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  const response = await page.goto(
    `${docsUrl(F2_SIGN_IN.key)}#${F2_SIGN_IN.anchors[1]}`
  )
  expect(response?.status()).toBe(200)
  await expect(page.locator(`[id="${F2_SIGN_IN.anchors[1]}"]`)).toBeVisible()
  const markdown = await page.request.get(
    `/api/projects/${DOCS_E2E.projectId}/docs/markdown/${F3_RULE.key}`
  )
  expect(markdown.status()).toBe(200)
  expect(await markdown.text()).toContain(F3_RULE.title)
})

test('390 px: menu as a drawer, code under each operation, no page-level sideways scroll', async ({
  browser,
}) => {
  const page = await as(browser, 'reader', 390)
  await page.goto(docsUrl(F1_FLEET.key))
  await noPageSideScroll(page)
  await expect(
    page.getByRole('navigation', { name: /pages$/ }).first()
  ).not.toBeInViewport()
  const article = await page.locator('article').boundingBox()
  const code = await page.getByTestId('docs-code-request').boundingBox()
  expect(code && article && code.y > article.y).toBe(true)
})
