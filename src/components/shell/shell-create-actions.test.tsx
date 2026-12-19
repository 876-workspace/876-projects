import { isValidElement } from 'react'
import { describe, expect, it } from 'vitest'

import { shellCreateActions } from './phone-shell.js'

const actions = [
  { label: 'Issue', href: '/issues/new' },
  { label: 'Project', href: '/projects/new' },
]

describe('shellCreateActions', () => {
  it('makes the first create destination the top bar primary, by name', () => {
    expect(shellCreateActions(actions)[0]).toMatchObject({
      kind: 'link',
      href: '/issues/new',
      label: 'New issue',
      placement: 'primary',
    })
  })

  it('puts the other create destinations in the actions menu', () => {
    expect(shellCreateActions(actions)[1]).toMatchObject({
      href: '/projects/new',
      label: 'New project',
      placement: 'overflow',
      group: 'create',
    })
  })

  it('keeps the descriptors serializable with renderable icons', () => {
    for (const { icon, ...data } of shellCreateActions(actions)) {
      expect(isValidElement(icon)).toBe(true)
      expect(JSON.parse(JSON.stringify(data))).toStrictEqual(data)
      expect(() => JSON.stringify(icon)).not.toThrow()
    }
  })

  it('offers nothing when no create destination is usable', () => {
    expect(shellCreateActions([])).toEqual([])
  })
})
