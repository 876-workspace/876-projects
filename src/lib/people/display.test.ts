import { describe, expect, it } from 'vitest'

import { memberDisplayName, personLabel, UNKNOWN_PERSON } from './display.js'

describe('person display', () => {
  it('prefers the full name, then email, and never an identifier', () => {
    expect(
      memberDisplayName({ first_name: 'Ada', last_name: 'Lovelace' })
    ).toBe('Ada Lovelace')
    expect(memberDisplayName({ email: 'ada@example.com' })).toBe(
      'ada@example.com'
    )
    expect(memberDisplayName({})).toBe('Unnamed member')
  })

  it('separates "no reference" from "unresolvable reference"', () => {
    const labels = { user_1: 'Ada Lovelace' }
    expect(personLabel(labels, 'user_1', 'No lead')).toBe('Ada Lovelace')
    expect(personLabel(labels, null, 'No lead')).toBe('No lead')
    expect(personLabel(labels, 'user_404', 'No lead')).toBe(UNKNOWN_PERSON)
    expect(personLabel({ user_404: ' user_404 ' }, 'user_404', 'No lead')).toBe(UNKNOWN_PERSON)
    expect(personLabel({}, 'toString', 'No lead')).toBe(UNKNOWN_PERSON)
  })
})
