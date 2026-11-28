import { describe, expect, it } from 'vitest'
import { moduleBookFixture, statementFixture } from './module-book-fixture'
import {
  availableTabs,
  coverageWords,
  parseTab,
  relationSentence,
  statementFactWords,
} from './module-words'

describe('coverageWords', () => {
  it('says counts in words', () => {
    expect(
      coverageWords({
        statements: 11,
        agreed: 9,
        verified: 8,
        reviewed: 4,
        differs: 3,
        undecided: 5,
      })
    ).toEqual(['8 of 11 rules have a test', '3 differ', '5 questions'])
    expect(
      coverageWords({
        statements: 1,
        agreed: 1,
        verified: 1,
        reviewed: 0,
        differs: 1,
        undecided: 1,
      })
    ).toEqual(['1 of 1 rule has a test', '1 differs', '1 question'])
    expect(
      coverageWords({
        statements: 0,
        agreed: 0,
        verified: 0,
        reviewed: 0,
        differs: 0,
        undecided: 0,
      })
    ).toEqual(['No rules yet'])
  })
})

describe('statementFactWords', () => {
  it('writes every fact as a sentence so colour is never the only signal', () => {
    const words = statementFactWords(
      statementFixture({
        id: 's',
        title: 't',
        observed: 'differs',
        facts: {
          agreed: 'agreed',
          observed: 'differs',
          verified: false,
          reviewed: false,
        },
      }),
      true
    )
    expect(words).toMatchObject({
      agreed: 'Agreed',
      code: 'Code does something else',
      proof: 'Test is failing',
      reviewed: 'Not read by a person',
    })
    expect(words.tone.code).toBe('negative')
  })
})

describe('relationSentence', () => {
  it('reads the relation as a sentence in both directions', () => {
    expect(relationSentence('Late fees', 'uses', 'out', 'Invoices')).toBe(
      'Late fees uses Invoices.'
    )
    expect(relationSentence('Late fees', 'uses', 'in', 'Reminders')).toBe(
      'Reminders is used by Late fees.'
    )
  })
})

describe('availableTabs', () => {
  it('leaves out tabs with nothing in them', () => {
    const empty = moduleBookFixture({
      understanding: {
        ...moduleBookFixture().understanding,
        statements: [],
        issues: [],
        changes: [],
      },
    })
    expect(availableTabs(empty)).toEqual(['overview'])
    expect(availableTabs(moduleBookFixture())).toEqual([
      'overview',
      'rules',
      'history',
    ])
    expect(parseTab('settings', ['overview', 'rules'])).toBe('overview')
    expect(parseTab('rules', ['overview', 'rules'])).toBe('rules')
  })
})
