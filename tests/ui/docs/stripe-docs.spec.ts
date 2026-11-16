import { mkdirSync } from 'node:fs'
import { expect, test, type Browser, type Page } from '@playwright/test'

import {
  DOCS_E2E,
  DOCS_E2E_PROJECT_DESCRIPTION,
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

/**
 * `page.goto` that waits out a dev server restart (next dev restarts itself
 * near its memory limit and drops the request with ERR_EMPTY_RESPONSE).
 */
async function open(page: Page, url: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await page.goto(url)
      await page.waitForLoadState('load')
      await page.waitForTimeout(1_500)
      return response
    } catch (error) {
      const retryable =
        /ERR_EMPTY_RESPONSE|ERR_CONNECTION_REFUSED|ERR_CONNECTION_RESET/.test(
          String(error)
        )
      if (!retryable || attempt >= 4) throw error
      await page.waitForTimeout(10_000)
    }
  }
}

/** The code panel renders inline below xl and in the right column at xl. */
const visibleTestId = (page: Page, id: string) =>
  page.getByTestId(id).locator('visible=true')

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
          await open(page, docsUrl(path))
          await noPageSideScroll(page)
          await shot(page, `after-${name}-${width}-${theme}`)
        })
})

test('Open Docs from the Project tabs: Project frame, name and docs summary, no work description', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await open(page, `/projects/${DOCS_E2E.projectId}`)
  await page
    .getByRole('navigation', { name: 'Detail sections' })
    .getByRole('link', { name: 'Docs', exact: true })
    .click()
  await expect(page).toHaveURL(
    new RegExp(`/projects/${DOCS_E2E.projectId}/docs$`),
    { timeout: 60_000 }
  )
  await expect
    .soft(page.getByRole('navigation', { name: 'Detail sections' }))
    .toBeVisible()
  await expect.soft(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect
    .soft(page.locator('body'))
    .not.toContainText(DOCS_E2E_PROJECT_DESCRIPTION)
})

test('Open Docs directly: the Docs landing page never shows the work description', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  const response = await open(page, `/projects/${DOCS_E2E.projectId}/docs`)
  expect(response?.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(await page.content()).not.toContain(DOCS_E2E_PROJECT_DESCRIPTION)
})

test('Open API reference: reader mode with one header, set switcher and three panes', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await open(page, docsUrl(F4_API_REFERENCE.setPath))
  await expect(page.locator('header')).toHaveCount(1)
  await expect(
    page.getByRole('navigation', { name: 'Docs location' })
  ).toBeVisible()
  await expect(page.getByLabel(/^Doc set:/)).toBeVisible()
  await expect(
    page.getByRole('navigation', { name: 'Detail sections' })
  ).toHaveCount(0)
  await expect(
    page.getByRole('navigation', { name: 'Breadcrumb' })
  ).toHaveCount(0)
  await open(page, docsUrl(F1_FLEET.key))
  await expect(visibleTestId(page, 'docs-code-request')).toBeVisible()
})

test('F4: no capital group titles and no method badges; computed labels', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await open(page, docsUrl(F4_API_REFERENCE.setPath))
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
  await open(page, docsUrl('sets/internals'))
  const menu = page.getByRole('navigation', { name: /pages$/ })
  await expect(menu.getByText('Web app routes')).toBeVisible()
  await expect(
    menu.getByText(/Retrieve (the delivery fleet|fleet status)/)
  ).toBeVisible()
  await open(page, docsUrl(F1_FLEET.key))
  await expect(visibleTestId(page, 'docs-code-request')).toContainText(
    '/api/delivery/fleet'
  )
  // The reader tier is the article without the closed How it's built block
  // (D05 keeps code-level text there, for everyone, collapsed).
  const readerText = await page.locator('article').evaluate((article) => {
    const copy = article.cloneNode(true) as HTMLElement
    copy
      .querySelectorAll('[data-testid="docs-how-its-built"]')
      .forEach((el) => el.remove())
    return copy.textContent ?? ''
  })
  for (const text of F1_FLEET.readerMustNotShow)
    expect.soft(readerText, `reader article shows ${text}`).not.toContain(text)
  await expect
    .soft(page.getByTestId('docs-how-its-built').first())
    .not.toHaveAttribute('open', /.*/)
})

test('F2 sign-in: one menu item per operation, each linking to an anchor on the page', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await open(page, docsUrl(F2_SIGN_IN.key))
  const menu = page.getByRole('navigation', { name: /pages$/ })
  for (const anchor of F2_SIGN_IN.anchors) {
    await expect.soft(menu.locator(`a[href$="#${anchor}"]`)).toHaveCount(1)
    await expect.soft(page.locator(`[id="${anchor}"]`)).toHaveCount(1)
  }
})

test('Long label: at most two lines, no clipping, no sideways scroll at 280 px', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await open(page, docsUrl(F4_API_REFERENCE.setPath))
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
  await open(page, docsUrl(F4_API_REFERENCE.setPath))
  await expect(
    page.getByRole('navigation', { name: /pages$/ }).getByText(/tools\/call/i)
  ).toHaveCount(0)
  await open(page, docsUrl('sets/mcp-tools'))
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
  await open(page, docsUrl(F3_RULE.key))
  const html = await page.content()
  for (const text of READER_FORBIDDEN_TEXT)
    expect.soft(html, `reader HTML shows ${text}`).not.toContain(text)
  for (const text of [...READER_FORBIDDEN_JSON, 'enforcedAt'])
    for (const body of json)
      expect.soft(body, `reader page JSON carries ${text}`).not.toContain(text)
  await expect.soft(page.getByTestId('docs-status-dot')).toHaveCount(0)
  for (const summary of ["How it's built", 'About this page']) {
    const details = page.locator('details', {
      has: page.locator('summary', { hasText: summary }),
    })
    await expect.soft(details.first(), `${summary} exists`).toBeAttached()
    expect
      .soft(
        await details.evaluateAll((all) =>
          all.some((d) => d.hasAttribute('open'))
        ),
        `${summary} is open`
      )
      .toBe(false)
  }
  if (DOCS_E2E.apiDocsUrl && DOCS_E2E.readerToken) {
    const response = await page.request.get(
      `${DOCS_E2E.apiDocsUrl}/pages/by-key?key=${encodeURIComponent(F3_RULE.key)}`,
      { headers: { authorization: `Bearer ${DOCS_E2E.readerToken}` } }
    )
    const body = await response.text()
    for (const text of [...READER_FORBIDDEN_JSON, 'enforcedAt'])
      expect.soft(body, `reader API JSON carries ${text}`).not.toContain(text)
  }
})

test('Maintainer: status dot with tooltip, Maintain link, same article', async ({
  browser,
}) => {
  const reader = await as(browser, 'reader')
  await open(reader, docsUrl(F3_RULE.key))
  const readerArticle = await reader.locator('article h2').allTextContents()
  const page = await as(browser, 'maintainer')
  await open(page, docsUrl(F3_RULE.key))
  const dot = page.getByTestId('docs-status-dot')
  await expect.soft(dot, 'maintainer status dot').toBeVisible()
  await expect.soft(dot).toHaveAttribute('title', /.+/)
  await expect.soft(page.getByRole('link', { name: 'Maintain' })).toBeVisible()
  expect
    .soft(await page.locator('article h2').allTextContents())
    .toEqual(readerArticle)
})

test('Code example without a documented response: "No example response yet"', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  await open(page, docsUrl(F1_FLEET.key))
  await expect(visibleTestId(page, 'docs-code-response')).toContainText(
    'No example response yet'
  )
  await expect(visibleTestId(page, 'docs-code-request')).not.toContainText(
    'localhost'
  )
})

test('Old URL, anchor and Copy as Markdown resolve to the same content', async ({
  browser,
}) => {
  const page = await as(browser, 'reader')
  const response = await open(
    page,
    `${docsUrl(F2_SIGN_IN.key)}#${F2_SIGN_IN.anchors[1]}`
  )
  expect(response?.status()).toBe(200)
  await expect
    .soft(page.locator(`[id="${F2_SIGN_IN.anchors[1]}"]`))
    .toBeVisible()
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
  await open(page, docsUrl(F1_FLEET.key))
  await noPageSideScroll(page)
  await expect(
    page.getByRole('navigation', { name: /pages$/ }).first()
  ).not.toBeInViewport()
  const article = await page.locator('article').boundingBox()
  const code = await visibleTestId(page, 'docs-code-request').boundingBox()
  expect(code && article && code.y > article.y).toBe(true)
})

test('390 px: the phone "On this page" list matches the article the reader sees', async ({
  browser,
}) => {
  const page = await as(browser, 'reader', 390)
  await open(page, docsUrl(F3_RULE.key))
  const phone = page.locator('details', {
    has: page.locator('summary', { hasText: 'On this page' }),
  })
  await expect(phone).toBeVisible()
  await phone.locator('summary').click()
  const list = phone.getByRole('navigation', { name: 'On this page' })
  await expect(list).toBeVisible()
  const phoneIds = (await list
    .locator('a')
    .evaluateAll((links) =>
      links.map((a) => (a.getAttribute('href') ?? '').replace(/^#/, ''))
    )) as string[]
  // Sections of the reading flow: anchored h2 sections outside How it's built.
  const articleIds = await page
    .locator('article')
    .evaluate((article) =>
      [...article.querySelectorAll('section[id]')]
        .filter(
          (s) =>
            !s.closest('[data-testid="docs-how-its-built"]') &&
            !s.closest('details:not([open])') &&
            s.querySelector(':scope > h2, :scope h2')
        )
        .map((s) => s.id)
    )
  expect(phoneIds.length).toBeGreaterThan(0)
  expect.soft(phoneIds).toEqual(articleIds)
  expect.soft(phoneIds).not.toContain('how-it-s-built')
  for (const id of phoneIds)
    await expect
      .soft(page.locator(`[id="${id}"]`), `target #${id}`)
      .toBeVisible()
  await noPageSideScroll(page)
})
