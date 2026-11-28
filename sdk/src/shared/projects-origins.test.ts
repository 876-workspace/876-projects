import { describe, expect, it } from 'vitest'
import { projectsWebOrigin } from './projects-origins.js'

describe('projectsWebOrigin', () => {
  it('uses the canonical setting before the legacy settings', () => {
    expect(
      projectsWebOrigin({
        PROJECTS_PUBLIC_URL: ' https://projects.example.test/// ',
        PROJECTS_WEB_URL: 'https://old-api.example.test',
        NEXT_PUBLIC_PROJECTS_URL: 'https://old-web.example.test',
      })
    ).toBe('https://projects.example.test')
  })

  it('falls back to the legacy API setting when the canonical setting is blank', () => {
    expect(
      projectsWebOrigin({
        PROJECTS_PUBLIC_URL: ' ',
        PROJECTS_WEB_URL: 'https://old-api.example.test/',
        NEXT_PUBLIC_PROJECTS_URL: 'https://old-web.example.test',
      })
    ).toBe('https://old-api.example.test')
  })

  it('falls back to the legacy public setting when the other settings are absent', () => {
    expect(
      projectsWebOrigin({
        NEXT_PUBLIC_PROJECTS_URL: 'https://old-web.example.test',
      })
    ).toBe('https://old-web.example.test')
  })

  it('uses the standalone web port when the settings are blank or absent', () => {
    expect(projectsWebOrigin({ PROJECTS_WEB_URL: ' ' })).toBe(
      'http://localhost:3008'
    )
  })
})
