import { test as base } from '@playwright/test'

const STORAGE_STATE = process.env.PROJECTS_E2E_STORAGE_STATE

/**
 * Signed-in Projects specs (Console D14). They run with the saved session of
 * a Projects test user, named by PROJECTS_E2E_STORAGE_STATE and kept outside
 * the repository. Without it every test skips: there is no authentication
 * bypass, test-only route or flag.
 */
export const signedInTest = base.extend({
  storageState: async ({}, use) => {
    await use(STORAGE_STATE)
  },
})

signedInTest.beforeEach(() => {
  signedInTest.skip(
    !STORAGE_STATE,
    'PROJECTS_E2E_STORAGE_STATE is not set: signed-in Projects pages need the saved session of a Projects test user (Console D14).'
  )
})

export { expect } from '@playwright/test'
