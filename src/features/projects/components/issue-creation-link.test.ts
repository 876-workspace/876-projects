import { expect, it } from 'vitest'
import { issueCreationLink, readIssueCreationLink } from './issue-creation-link'

it('serializes only the allowed, bounded composer defaults', () => {
  const url = new URL(
    issueCreationLink('https://example.test', {
      workspace: 'org_1',
      project: 'p_1',
      template: 't_1',
      title: 'a'.repeat(500),
    })
  )
  expect(url.pathname).toBe('/issues/new')
  expect(url.searchParams.get('title')).toHaveLength(300)
  expect(
    readIssueCreationLink({
      ...Object.fromEntries(url.searchParams),
      description: 'ignored',
    })
  ).toEqual({
    workspace: 'org_1',
    project: 'p_1',
    template: 't_1',
    title: 'a'.repeat(300),
    invalid: false,
  })
})

it('does not interpret legacy links as shared creations and flags invalid identifiers', () => {
  expect(readIssueCreationLink({ project: 'p_1' })).toBeNull()
  expect(
    readIssueCreationLink({
      compose: '1',
      workspace: ['a', 'b'],
      project: '../outside',
    })
  ).toMatchObject({ workspace: '', project: undefined, invalid: true })
})
