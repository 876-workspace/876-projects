import { describe, expect, it } from 'vitest'
import { mapGitHubIssues } from '../mappers/github-issues.js'

describe('mapGitHubIssues', () => {
  it('rejects invalid JSON payload', () => {
    const result = mapGitHubIssues('not json')
    expect(result.bundle.rows).toHaveLength(0)
    expect(result.rowErrors).toHaveLength(1)
    expect(result.rowErrors[0]?.message).toContain('not valid JSON')
  })

  it('maps array of GitHub issues with title, body, labels, priority and status', () => {
    const raw = [
      {
        id: 101,
        number: 1,
        title: 'Crash on login',
        body: 'Steps to reproduce: ...',
        state: 'open',
        html_url: 'https://github.com/org/repo/issues/1',
        labels: [{ name: 'bug' }, { name: 'priority:urgent' }],
      },
      {
        id: 102,
        number: 2,
        title: 'Resolved task',
        body: 'Done already',
        state: 'closed',
        html_url: 'https://github.com/org/repo/issues/2',
        labels: ['feature', 'priority:low'],
      },
    ]

    const result = mapGitHubIssues(JSON.stringify(raw))
    expect(result.rowErrors).toHaveLength(0)
    expect(result.bundle.rows).toHaveLength(2)

    const row0 = result.bundle.rows[0]
    expect(row0?.kind).toBe('work-item')
    if (row0?.kind === 'work-item') {
      expect(row0.workItem.title).toBe('Crash on login')
      expect(row0.workItem.description).toBe('Steps to reproduce: ...')
      expect(row0.workItem.status).toBe('todo')
      expect(row0.workItem.priority).toBe('urgent')
      expect(row0.workItem.labels).toEqual(['bug', 'priority:urgent'])
      expect(row0.workItem.githubIssueId).toBe('101')
      expect(row0.workItem.githubIssueNumber).toBe(1)
      expect(row0.workItem.githubIssueUrl).toBe(
        'https://github.com/org/repo/issues/1'
      )
    }

    const row1 = result.bundle.rows[1]
    if (row1?.kind === 'work-item') {
      expect(row1.workItem.title).toBe('Resolved task')
      expect(row1.workItem.status).toBe('todo')
      expect(row1.workItem.warnings).toEqual([
        expect.stringContaining('no status mapping'),
      ])
      expect(row1.workItem.priority).toBe('low')
    }
  })

  it('skips pull requests present in the issues listing', () => {
    const raw = [
      {
        id: 201,
        number: 10,
        title: 'Real issue',
        state: 'open',
      },
      {
        id: 202,
        number: 11,
        title: 'PR disguised as issue',
        state: 'open',
        pull_request: { url: 'https://api.github.com/repos/org/repo/pulls/11' },
      },
    ]

    const result = mapGitHubIssues(JSON.stringify(raw))
    expect(result.bundle.rows).toHaveLength(1)
    expect(result.notes).toContain('Skipped 1 pull request(s).')
  })

  it('resolves assignees via userMapping and reports unmapped assignees', () => {
    const raw = [
      {
        id: 301,
        number: 5,
        title: 'Assigned issue',
        state: 'open',
        assignee: { id: 1234, login: 'octocat' },
      },
      {
        id: 302,
        number: 6,
        title: 'Unmapped assigned issue',
        state: 'open',
        assignee: { id: 9999, login: 'stranger' },
      },
    ]

    const result = mapGitHubIssues(JSON.stringify(raw), {
      userMapping: { '1234': 'usr_internal_1' },
    })

    expect(result.bundle.rows).toHaveLength(2)

    const row0 = result.bundle.rows[0]
    if (row0?.kind === 'work-item') {
      expect(row0.workItem.assigneeUserId).toBe('usr_internal_1')
      expect(row0.workItem.unmappedAssignees).toBeNull()
    }

    const row1 = result.bundle.rows[1]
    if (row1?.kind === 'work-item') {
      expect(row1.workItem.assigneeUserId).toBeNull()
      expect(row1.workItem.unmappedAssignees).toEqual([
        { githubUserId: '9999', login: 'stranger' },
      ])
    }

    expect(result.notes).toContain('Unmapped GitHub assignees: stranger.')
  })

  it('maps milestones to milestoneTitle for Goal attachment and extracts comments', () => {
    const raw = {
      repositoryId: 'repo_alpha',
      issues: [
        {
          id: 401,
          number: 20,
          title: 'Milestone issue',
          state: 'open',
          milestone: { id: 55, number: 1, title: 'v1.0 Launch' },
          comments_data: [
            {
              id: 901,
              body: 'First comment on external issue',
              created_at: '2026-10-15T12:00:00Z',
              user: { id: 777, login: 'collaborator' },
            },
          ],
        },
      ],
    }

    const result = mapGitHubIssues(JSON.stringify(raw))
    expect(result.bundle.rows).toHaveLength(1)
    const row = result.bundle.rows[0]
    if (row?.kind === 'work-item') {
      expect(row.workItem.repositoryId).toBe('repo_alpha')
      expect(row.workItem.milestoneTitle).toBe('v1.0 Launch')
      expect(row.workItem.comments).toHaveLength(1)
      expect(row.workItem.comments?.[0]).toEqual({
        githubCommentId: '901',
        body: 'First comment on external issue',
        authorGithubUserId: '777',
        createdAt: Math.floor(Date.parse('2026-10-15T12:00:00Z') / 1000),
      })
    }

    expect(result.notes).toContain('Milestones mapped to Goals: v1.0 Launch.')
  })
})
