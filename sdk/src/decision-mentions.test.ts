import { describe, expect, it } from 'vitest'
import { parseDecisionMentions } from './decision-mentions.js'

describe('parseDecisionMentions', () => {
  it('parses the three forms', () => {
    expect(parseDecisionMentions('Governed by [[decision:D08]].')).toEqual([
      { planKey: null, number: 8 },
    ])
    expect(parseDecisionMentions('Governed by [[decision:8]].')).toEqual([
      { planKey: null, number: 8 },
    ])
    expect(
      parseDecisionMentions('Governed by [[decision:PLAN-KEY/D08]].')
    ).toEqual([{ planKey: 'PLAN-KEY', number: 8 }])
  })

  it('deduplicates mentions', () => {
    const markdown =
      'Ref [[decision:D08]], and again [[decision:8]], and [[decision:D08]].'
    expect(parseDecisionMentions(markdown)).toEqual([
      { planKey: null, number: 8 },
    ])

    const crossPlan =
      'Ref [[decision:PLAN/D01]], [[decision:PLAN/1]], and [[decision:OTHER/D01]].'
    expect(parseDecisionMentions(crossPlan)).toEqual([
      { planKey: 'PLAN', number: 1 },
      { planKey: 'OTHER', number: 1 },
    ])
  })

  it('keeps a project number separate from the old Plan-local label', () => {
    expect(parseDecisionMentions('[[decision:D08]] [[decision:#0008]] [[decision:#8]]')).toEqual([
      { planKey: null, number: 8 },
      { planKey: null, number: 8, projectNumber: true },
    ])
  })

  it('ignores D00 and zero', () => {
    const markdown =
      'Invalid [[decision:D00]], [[decision:0]], [[decision:PLAN/D0000]].'
    expect(parseDecisionMentions(markdown)).toEqual([])
  })

  it('preserves multiple mentions in order', () => {
    const markdown = `
      First [[decision:D01]].
      Second [[decision:AUTH/D42]].
      Third [[decision:12]].
      Repeat [[decision:D01]].
      Fourth [[decision:CORE/3]].
    `
    expect(parseDecisionMentions(markdown)).toEqual([
      { planKey: null, number: 1 },
      { planKey: 'AUTH', number: 42 },
      { planKey: null, number: 12 },
      { planKey: 'CORE', number: 3 },
    ])
  })

  it('parses mentions inside fenced code blocks (accepted simplification)', () => {
    const markdown = '```markdown\n[[decision:D09]]\n```'
    expect(parseDecisionMentions(markdown)).toEqual([
      { planKey: null, number: 9 },
    ])
  })
})
