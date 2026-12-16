import { afterEach, beforeEach, vi } from 'vitest'
import { PROJECTS_PRODUCT_MANIFEST } from '@876/projects/product'
import { PROJECTS_MODULE_CATALOG } from '@876/projects/settings-catalog'

import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from './fake-service-auth.js'

vi.mock('../platform/workspace-membership.js', () => ({
  isWorkspaceMember: vi.fn(async () => true),
  isWorkspaceAdmin: vi.fn(async () => false),
}))

// Domain route tests start with every module on, including the ones that are off
// by default for a new organization.
// Module-access HTTP tests replace these external-read fixtures to prove denial.
vi.mock('../platform/module-entitlements.js', () => ({
  resolveModuleEntitlements: vi.fn(async () =>
    PROJECTS_PRODUCT_MANIFEST.modules.map((module) => module.key)
  ),
}))
vi.mock('../modules/module-state/module-state.repository.js', async () => {
  const actual = await vi.importActual<
    typeof import('../modules/module-state/module-state.repository.js')
  >('../modules/module-state/module-state.repository.js')
  if (process.env.PROJECTS_DELIVERY_DB_TESTS === '1') return actual
  return {
    ...actual,
    list: vi.fn(async () =>
      PROJECTS_MODULE_CATALOG.filter((module) => !module.enabledByDefault).map(
        (module) => ({ module: module.key, isEnabled: true })
      )
    ),
  }
})

// Every Projects route shares the single operator tier
// (`projects.platform.manage`), so module tests install one scoped platform
// token. Tier behavior itself is covered in `src/http/internal-auth.test.ts`
// with an explicit per-test authenticator.
// Imported lazily: loading the provider registry here would bind the real
// local repositories before a test file's own vi.mock calls are registered.
beforeEach(async () => {
  const { setServiceAuthenticatorForTests } =
    await import('../http/scoped-auth.js')
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      'scoped-test-token': fakePrincipal({
        scopes: ['projects.platform.manage'],
      }),
    })
  )
})

afterEach(async () => {
  const { setServiceAuthenticatorForTests } =
    await import('../http/scoped-auth.js')
  setServiceAuthenticatorForTests(null)
  const { setProvidersForTest } = await import('../providers/index.js')
  setProvidersForTest()
})
