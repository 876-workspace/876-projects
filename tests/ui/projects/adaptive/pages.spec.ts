import { expect, type Page } from '@playwright/test'

import { signedInTest } from './signed-in'
import { checkAdaptivePage, expectNoHorizontalOverflow } from './support'

/**
 * Phase 6: one signed-in smoke per page group moved in Phases 4 to 6. Each
 * runs at the project's own size (390 on the phone projects, 1440 on
 * desktop) and again at 320 wide. Without the saved session every test
 * skips; routes under a project also need PROJECTS_E2E_PROJECT_ID.
 */
type Smoke = {
  group: string
  /** `{project}` is replaced by PROJECTS_E2E_PROJECT_ID. */
  path: string
  /** The phone top bar configuration the route resolves to. */
  config: string
  /** The phone top bar shows a back button. */
  back: boolean
  /** The primary action's accessible name, when the page has one. */
  primary?: string
}

const SMOKES: Smoke[] = [
  {
    group: 'Settings',
    path: '/settings/webhooks',
    config: 'pushed-list',
    back: true,
    primary: 'New endpoint',
  },
  { group: 'Reports', path: '/reports', config: 'root-list', back: false },
  {
    group: 'Dashboards',
    path: '/dashboards',
    config: 'root-list',
    back: false,
  },
  {
    group: 'Customers',
    path: '/projects/{project}/clients',
    config: 'record',
    back: true,
  },
  { group: 'Runs', path: '/runs', config: 'root-list', back: false },
  {
    group: 'AI catalog',
    path: '/runs/ai-catalog',
    config: 'pushed-list',
    back: true,
  },
  {
    group: 'Time',
    path: '/time',
    config: 'root-list',
    back: false,
    primary: 'Add entry',
  },
  { group: 'Docs', path: '/docs', config: 'root-list', back: false },
  {
    group: 'Finance',
    path: '/projects/{project}/finance',
    config: 'record',
    back: true,
  },
  {
    group: 'Intake and forms',
    path: '/forms/custom',
    config: 'pushed-list',
    back: true,
  },
  { group: 'Fleet', path: '/fleet', config: 'root-list', back: false },
  { group: 'Agents', path: '/agents', config: 'root-list', back: false },
  { group: 'Design', path: '/design', config: 'pushed-page', back: true },
]

const PROJECT_ID = process.env.PROJECTS_E2E_PROJECT_ID

function isPhone(projectName: string) {
  return projectName.startsWith('projects-phone')
}

async function expectPrimaryReachable(
  page: Page,
  name: string,
  phone: boolean
) {
  const scope = phone
    ? page.locator('[data-slot="topbar-actions"]')
    : page.locator('[data-slot="page-header-actions"]')
  const direct = scope
    .getByRole('link', { name })
    .or(scope.getByRole('button', { name }))
  if (await direct.count()) {
    await expect(direct.first()).toBeVisible()
    return
  }
  await scope.getByRole('button', { name: 'More actions' }).click()
  await expect(page.getByRole('menuitem', { name })).toBeVisible()
  await page.keyboard.press('Escape')
}

signedInTest.describe('Projects pages (Phase 6)', () => {
  for (const smoke of SMOKES)
    signedInTest(
      `${smoke.group}: ${smoke.path}`,
      async ({ page }, testInfo) => {
        signedInTest.skip(
          smoke.path.includes('{project}') && !PROJECT_ID,
          'PROJECTS_E2E_PROJECT_ID is not set.'
        )
        const phone = isPhone(testInfo.project.name)
        await page.goto(smoke.path.replace('{project}', PROJECT_ID ?? ''))
        await expect(page.locator('main')).toBeVisible()

        if (phone) {
          await expect(page.locator('[data-slot="topbar"]')).toHaveAttribute(
            'data-topbar',
            smoke.config
          )
          await expect(page.locator('[data-slot="topbar-back"]')).toHaveCount(
            smoke.back ? 1 : 0
          )
        }
        if (smoke.primary)
          await expectPrimaryReachable(page, smoke.primary, phone)

        await checkAdaptivePage(page)
        await page.setViewportSize({ width: 320, height: 700 })
        await expectNoHorizontalOverflow(page)
      }
    )
})
