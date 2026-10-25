import { describe, expect, it } from 'vitest'

import { isActiveProjectsPath } from './nav-path.js'

describe('isActiveProjectsPath', () => {
  it('matches / exactly', () => {
    expect(isActiveProjectsPath('/', '/')).toBe(true)
    expect(isActiveProjectsPath('/projects', '/')).toBe(false)
  })

  it('matches a section and everything beneath it', () => {
    expect(isActiveProjectsPath('/projects', '/projects')).toBe(true)
    expect(isActiveProjectsPath('/projects/abc', '/projects')).toBe(true)
    expect(isActiveProjectsPath('/issues', '/projects')).toBe(false)
  })

  it('does not match sibling prefixes', () => {
    expect(isActiveProjectsPath('/projects-new', '/projects')).toBe(false)
  })
})
