import { describe, expect, it, vi } from 'vitest'
import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import { testCredential } from '../test-credential.js'
import { createCustomModulesResource } from './custom-modules.js'
import { customModuleFormReceiptSchema, customModuleFormSchema } from '../types/custom-module-form.js'

vi.mock('../request.js', () => ({ request: vi.fn() }))

describe('Custom collection intake SDK', () => {
  it('uses the tenant-qualified collection and separate settings path', async () => {
    const resource = createCustomModulesResource(buildRuntime({
      baseUrl: 'http://localhost:4030', credential: testCredential().credential,
    }))
    const base = '/v1/organizations/org%201/custom-modules/mod%2F1/intake-form'
    const body = {
      nonce: '4e13aa56-e80d-4721-b71b-c51abc0adc51', revision: '43cea32e-eac2-4d8e-9088-439013f299cf',
      title: 'Record', fields: [],
    }
    await resource.retrieveIntakeForm('org 1', 'mod/1')
    await resource.submitIntakeForm('org 1', 'mod/1', body)
    await resource.retrieveIntakeFormSettings('org 1', 'mod/1')
    await resource.updateIntakeFormSettings('org 1', 'mod/1', { enabled: true, heading: 'Form', instructions: null })
    expect(vi.mocked(request).mock.calls.map((call) => call[1])).toEqual([
      expect.objectContaining({ method: 'GET', path: base }),
      expect.objectContaining({ method: 'POST', path: base, body }),
      expect.objectContaining({ method: 'GET', path: `${base}/settings` }),
      expect.objectContaining({ method: 'PUT', path: `${base}/settings` }),
    ])
    expect(vi.mocked(request).mock.calls[0][2]).toBe(customModuleFormSchema)
    expect(vi.mocked(request).mock.calls[1][2]).toBe(customModuleFormReceiptSchema)
  })
})
