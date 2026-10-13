import { expect, it } from 'vitest'
import { primaryDevelopmentLink } from './primary-development-link'

const link = (
  kind: string,
  state: string | null = null,
  url = 'https://github.com/org/repo'
) => ({
  id: kind + state,
  kind,
  state,
  url,
  label: kind,
  repositoryId: null,
})
it('prefers open PR, any PR, branch, then commit without mutating inputs', () => {
  const commit = link('commit')
  const branch = link('branch')
  const closed = link('pull-request', 'closed')
  const open = link('pull-request', 'open')
  const links = [commit, branch, closed, open]
  expect(primaryDevelopmentLink(links)).toBe(open)
  expect(links[0]).toBe(commit)
  expect(primaryDevelopmentLink(links.slice(0, 3))).toBe(closed)
  expect(primaryDevelopmentLink(links.slice(0, 2))).toBe(branch)
  expect(primaryDevelopmentLink([commit])).toBe(commit)
})
it('only renders stored web URLs and permits an unlinked branch as text', () => {
  expect(
    primaryDevelopmentLink([
      link('pull-request', 'open', 'javascript:alert(1)'),
    ])
  ).toBeNull()
  expect(primaryDevelopmentLink([link('commit', null, '/invented')])).toBeNull()
  expect(primaryDevelopmentLink([link('branch', null, '')])?.url).toBe('')
  expect(primaryDevelopmentLink([])).toBeNull()
})
