import { afterEach, beforeEach } from 'vitest'

import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '@876/core/service-auth/fake'

import { setServiceAuthenticatorForTests } from '../http/scoped-auth.js'

// Every Projects route shares the single operator tier
// (`projects.platform.manage`), so module tests install one scoped platform
// token. Tier behavior itself is covered in `src/http/internal-auth.test.ts`
// with an explicit per-test authenticator.
beforeEach(() => {
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      'scoped-test-token': fakePrincipal({
        scopes: ['projects.platform.manage'],
      }),
    })
  )
})

afterEach(() => {
  setServiceAuthenticatorForTests(null)
})
