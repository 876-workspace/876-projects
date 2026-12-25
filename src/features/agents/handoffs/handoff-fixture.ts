import type { WorkHandoff, WorkHandoffItem } from '@876/projects/contracts'

export const NOW = 1_900_000_000

export const item = (
  position: number,
  overrides: Partial<WorkHandoffItem> = {}
): WorkHandoffItem => ({
  position,
  briefId: `brf_${position}`,
  briefKey: `example-${position}`,
  title: `Example phase ${position}`,
  issueKey: `APP-${position}`,
  issueKeys: [`APP-${position}`],
  status: 'waiting',
  executionId: null,
  message: null,
  messageAt: null,
  startedAt: null,
  finishedAt: null,
  pullRequestUrl: null,
  awaitingReview: false,
  ...overrides,
})

/** A made-up handoff for tests: two waiting phases and an active key. */
export const handoff = (overrides: Partial<WorkHandoff> = {}): WorkHandoff => ({
  object: 'projects.work-handoff',
  id: 'who_1',
  projectId: 'prj_1',
  projectKey: 'APP',
  planId: 'plan_1',
  title: 'Example plan',
  harness: 'claude-duet',
  harnessName: 'Claude Duet',
  model: 'model-1',
  status: 'open',
  closeReason: null,
  key: { lastFour: 'abcd', expiresAt: NOW + 604_800, state: 'active' },
  createdByUserId: null,
  createdByExecutionId: null,
  lastContactAt: null,
  createdAt: NOW - 3600,
  closedAt: null,
  items: [item(1), item(2)],
  ...overrides,
})
