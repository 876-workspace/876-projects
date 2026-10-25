import { expect, it } from 'vitest'
import { timeLocal } from './local.js'
it('selects Projects-owned time tracking without an external client', () => {
  expect(timeLocal).toEqual({ kind: 'local' })
})
