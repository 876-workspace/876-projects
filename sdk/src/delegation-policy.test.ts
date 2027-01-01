import { describe, expect, it } from 'vitest'
import {
  checkModelPolicy,
  modelNameWithoutEffort,
  selectorMatches,
} from './delegation-policy.js'

const id = {
  harnessKey: 'agy',
  modelKey: 'gemini-3.8-flash-high',
  rawModel: 'gemini-3.8-flash-high-raw',
  modelFamily: 'gemini-3.8-flash',
}
const none = { allowed: [], denied: [], sizeLimits: [] }

describe('selectorMatches', () => {
  it('matches harness, model key, raw id and family', () => {
    expect(selectorMatches({ harness: 'agy' }, id)).toBe(true)
    expect(selectorMatches({ harness: 'codex' }, id)).toBe(false)
    expect(selectorMatches({ model: 'gemini-3.8-flash-high' }, id)).toBe(true)
    expect(selectorMatches({ model: 'gemini-3.8-flash-high-raw' }, id)).toBe(
      true
    )
    expect(selectorMatches({ model: 'other' }, id)).toBe(false)
    expect(selectorMatches({ family: 'gemini-3.8-flash' }, id)).toBe(true)
    expect(selectorMatches({ family: 'gemini-*' }, id)).toBe(true)
    expect(selectorMatches({ family: 'gpt-*' }, id)).toBe(false)
    expect(
      selectorMatches({ family: 'gemini-*' }, { ...id, modelFamily: null })
    ).toBe(false)
  })
})

describe('checkModelPolicy', () => {
  it('denies before allowing', () => {
    const rules = {
      ...none,
      allowed: [{ harness: 'agy' }],
      denied: [{ family: 'gemini-*' }],
    }
    expect(checkModelPolicy(id, rules, null)).toEqual({
      ok: false,
      code: 'model-denied',
    })
  })
  it('applies the allow list only when it is not empty', () => {
    expect(checkModelPolicy(id, none, null)).toEqual({ ok: true })
    expect(
      checkModelPolicy(id, { ...none, allowed: [{ harness: 'codex' }] }, null)
    ).toEqual({ ok: false, code: 'model-not-allowed' })
  })
  it('checks size limits', () => {
    const rules = {
      ...none,
      sizeLimits: [
        { selector: { family: 'gemini-3.8-flash' }, maxSize: 'small' as const },
      ],
    }
    expect(checkModelPolicy(id, rules, 'small')).toEqual({ ok: true })
    expect(checkModelPolicy(id, rules, 'large')).toEqual({
      ok: false,
      code: 'brief-too-large',
      maxSize: 'small',
    })
    expect(checkModelPolicy(id, rules, null)).toEqual({ ok: true })
  })
  it('treats an unknown family as its own answer when a rule names one', () => {
    const unknown = { ...id, modelFamily: null }
    expect(
      checkModelPolicy(
        unknown,
        { ...none, denied: [{ family: 'gemini-*' }] },
        null
      )
    ).toEqual({
      ok: false,
      code: 'family-unknown',
      rule: { family: 'gemini-*' },
    })
    expect(
      checkModelPolicy(
        unknown,
        { ...none, allowed: [{ model: 'gemini-3.8-flash-high' }] },
        null
      )
    ).toEqual({ ok: true })
    expect(
      checkModelPolicy(
        unknown,
        {
          ...none,
          allowed: [{ model: 'gemini-3.8-flash-high' }],
          denied: [{ family: 'gemini-*' }],
        },
        null
      )
    ).toEqual({ ok: true })
    expect(
      checkModelPolicy(
        unknown,
        { ...none, denied: [{ harness: 'codex' }] },
        null
      )
    ).toEqual({
      ok: true,
    })
  })
  it('refuses for an unknown family only where a size limit could change the answer', () => {
    const unknown = { ...id, modelFamily: null }
    const stock = { family: 'gemini-3.8-flash' }
    const rules = {
      ...none,
      sizeLimits: [{ selector: stock, maxSize: 'small' as const }],
    }
    expect(checkModelPolicy(unknown, rules, 'small')).toEqual({ ok: true })
    expect(checkModelPolicy(unknown, rules, 'large')).toEqual({
      ok: false,
      code: 'family-unknown',
      rule: stock,
    })
    // A limit further down would refuse, and the unknown one would allow it.
    const below = {
      ...none,
      sizeLimits: [
        { selector: stock, maxSize: 'large' as const },
        { selector: { harness: 'agy' }, maxSize: 'small' as const },
      ],
    }
    expect(checkModelPolicy(unknown, below, 'small')).toEqual({ ok: true })
    expect(checkModelPolicy(unknown, below, 'large')).toEqual({
      ok: false,
      code: 'family-unknown',
      rule: stock,
    })
  })
  it('holds no family size limit against a launch that names no model', () => {
    const toolDefault = {
      harnessKey: 'claude',
      modelKey: '',
      rawModel: '',
      modelFamily: null,
    }
    const family = {
      selector: { family: 'gemini-3.8-flash' },
      maxSize: 'small' as const,
    }
    expect(
      checkModelPolicy(toolDefault, { ...none, sizeLimits: [family] }, 'large')
    ).toEqual({ ok: true })
    // A limit on the tool still matches, and a family deny is still held.
    const tool = { selector: { harness: 'claude' }, maxSize: 'small' as const }
    expect(
      checkModelPolicy(
        toolDefault,
        { ...none, sizeLimits: [family, tool] },
        'large'
      )
    ).toEqual({ ok: false, code: 'brief-too-large', maxSize: 'small' })
    expect(
      checkModelPolicy(
        toolDefault,
        { ...none, denied: [family.selector] },
        'large'
      )
    ).toEqual({ ok: false, code: 'family-unknown', rule: family.selector })
  })
  it('starts on an allow entry that matches, whatever another family entry says', () => {
    const unknown = { ...id, modelFamily: null }
    const allowed = [{ family: 'gpt-*' }, { harness: 'agy' }]
    expect(checkModelPolicy(unknown, { ...none, allowed }, null)).toEqual({
      ok: true,
    })
  })
  it('holds a deny and a size limit for a name with an effort suffix', () => {
    const suffixed = {
      harnessKey: null,
      modelKey: null,
      rawModel: 'claude-opus-high',
      modelFamily: null,
    }
    const denied = [{ family: 'claude', model: 'claude-opus' }]
    expect(checkModelPolicy(suffixed, { ...none, denied }, null)).toEqual({
      ok: false,
      code: 'family-unknown',
      rule: denied[0],
    })
    expect(
      checkModelPolicy(
        { ...suffixed, modelFamily: 'claude' },
        { ...none, denied },
        null
      )
    ).toEqual({ ok: false, code: 'model-denied' })
    const short = {
      selector: { model: 'claude-opus' },
      maxSize: 'small' as const,
    }
    expect(
      checkModelPolicy(suffixed, { ...none, sizeLimits: [short] }, 'large')
    ).toEqual({ ok: false, code: 'brief-too-large', maxSize: 'small' })
    // A limit on the exact name decides, and an allow entry is not widened.
    const exact = {
      selector: { model: 'claude-opus-high' },
      maxSize: 'large' as const,
    }
    expect(
      checkModelPolicy(
        suffixed,
        { ...none, sizeLimits: [exact, short] },
        'large'
      )
    ).toEqual({ ok: true })
    expect(
      checkModelPolicy(
        suffixed,
        { ...none, allowed: [{ model: 'claude-opus' }] },
        null
      )
    ).toEqual({ ok: false, code: 'model-not-allowed' })
  })
  it('strips an effort suffix from a model name', () => {
    expect(modelNameWithoutEffort('gemini-3.8-flash-high')).toBe(
      'gemini-3.8-flash'
    )
    expect(modelNameWithoutEffort('gpt-6.2-sol')).toBe('gpt-6.2-sol')
  })
  it('still denies a rule that names the model when the family is unknown', () => {
    expect(
      checkModelPolicy(
        { ...id, modelFamily: null },
        { ...none, denied: [{ model: 'gemini-3.8-flash-high' }] },
        null
      )
    ).toEqual({ ok: false, code: 'model-denied' })
  })
})
