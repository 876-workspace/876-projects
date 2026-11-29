import type { AccessContext } from '@876/projects/shared/core/access/index'
import { describe, expect, it } from 'vitest'

import { resolveCreateActions } from './create-actions.js'

function context(modules: string[], permissions: string[]): AccessContext {
  return {
    subject: { userId: 'user_1' },
    modules,
    permissions,
    features: [],
    experiments: {},
  }
}

describe('resolveCreateActions', () => {
  it('lists Issue and Project when both module and permission gates pass', () => {
    expect(
      resolveCreateActions(
        context(['issues', 'projects'], ['issues.create', 'projects.create'])
      )
    ).toEqual([
      { label: 'Issue', href: '/issues/new' },
      { label: 'Project', href: '/projects/new' },
    ])
  })
  it('drops the action whose module is disabled', () => {
    expect(
      resolveCreateActions(
        context(['projects'], ['issues.create', 'projects.create'])
      )
    ).toEqual([{ label: 'Project', href: '/projects/new' }])
  })
  it('drops the action whose create permission is missing', () => {
    expect(
      resolveCreateActions(
        context(['issues', 'projects'], ['issues.view', 'projects.create'])
      )
    ).toEqual([{ label: 'Project', href: '/projects/new' }])
  })
  it('returns no actions when neither destination is usable', () => {
    expect(resolveCreateActions(context([], []))).toEqual([])
  })
})
