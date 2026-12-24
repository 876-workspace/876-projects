import { describe, expect, it } from 'vitest'

import { describeApiError } from './api-error.js'

describe('describeApiError', () => {

  it('prints only the code and message when there is no detail', () => {
    expect(
      describeApiError({
        code: 'projects/brief-not-found',
        message: 'Brief not found.',
      })
    ).toBe('Error [projects/brief-not-found]: Brief not found.')
  })
})
