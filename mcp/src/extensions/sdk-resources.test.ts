import {
  buildExtensionResources,
  registerExtensionResources,
  resetExtensionResourcesForTests,
} from '@876/projects/extensions'
import { afterEach, describe, expect, it } from 'vitest'

afterEach(() => resetExtensionResourcesForTests())

describe('SDK extension resources from the MCP package', () => {
  it('lets a hosted MCP entry register resources through the public subpath', () => {
    registerExtensionResources({ fixture: () => ({ ok: true }) })
    expect(buildExtensionResources({} as never)).toEqual({
      fixture: { ok: true },
    })
  })
})
