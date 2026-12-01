import { describe, expect, it } from 'vitest'

import { describeApiError } from './api-error.js'

describe('describeApiError', () => {
  it('names the code, the rejected field and the explanation', () => {
    expect(
      describeApiError({
        code: 'projects/invalid-request',
        message: 'The request could not be processed.',
        param: 'task',
        description: 'Provide task or briefId when creating a delegation.',
      })
    ).toBe(
      'Error [projects/invalid-request]: The request could not be processed. (field task: Provide task or briefId when creating a delegation.)'
    )
  })

  it('prints only the code and message when there is no detail', () => {
    expect(
      describeApiError({
        code: 'projects/brief-not-found',
        message: 'Brief not found.',
      })
    ).toBe('Error [projects/brief-not-found]: Brief not found.')
  })
})
