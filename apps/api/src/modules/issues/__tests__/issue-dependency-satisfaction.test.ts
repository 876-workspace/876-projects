import { describe, expect, it } from 'vitest'

import {
  dependencyReleased,
  type SatisfactionEvidence,
} from '../issue-dependency-satisfaction.js'

const none: SatisfactionEvidence = {
  merged: false,
  deployed: false,
  accepted: false,
}
const open = { completed: false, canceled: false }
const done = { completed: true, canceled: false }
const canceled = { completed: true, canceled: true }

describe('dependencyReleased', () => {
  it('releases a completed dependency when the predecessor is done', () => {
    expect(dependencyReleased('completed', done, undefined)).toBe(true)
    expect(dependencyReleased('completed', open, undefined)).toBe(false)
  })

  it.each(['merged', 'deployed', 'accepted'] as const)(
    'holds a %s dependency until its evidence exists, whatever the status',
    (rule) => {
      expect(dependencyReleased(rule, done, none)).toBe(false)
      expect(dependencyReleased(rule, open, { ...none, [rule]: true })).toBe(
        true
      )
    }
  )

  it('does not mix evidence kinds', () => {
    expect(dependencyReleased('merged', done, { ...none, deployed: true })).toBe(
      false
    )
  })

  it.each(['completed', 'merged', 'deployed', 'accepted'])(
    'releases a %s dependency when the predecessor is canceled',
    (rule) => {
      expect(dependencyReleased(rule, canceled, none)).toBe(true)
    }
  )
})
