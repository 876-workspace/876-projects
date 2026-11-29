import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { recordBuild, refreshRecordFile } from './refresh-record.mjs'

test('refreshRecordFile honours PROJECTS_DAEMON_DIR', () => {
  assert.equal(
    refreshRecordFile({ PROJECTS_DAEMON_DIR: '/d' }, '/h'),
    '/d/local-tools-refresh.json'
  )
  assert.equal(
    refreshRecordFile({}, '/h'),
    '/h/.876/daemon/local-tools-refresh.json'
  )
})

test('a manual build writes commit and time, clearing an older failure', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'rec-')), 'sub', 'r.json')
  recordBuild({ commit: 'a'.repeat(40), at: 5, file })
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), {
    knowledgeSyncedSha: null,
    catalogSyncedSha: null,
    builtSha: 'a'.repeat(40),
    at: 5,
    buildCompletedAt: 5,
    result: 'ok',
    error: null,
    failedSha: null,
  })
  writeFileSync(
    file,
    JSON.stringify({
      builtSha: 'old',
      at: 1,
      result: 'failed',
      error: 'host busy',
      failedSha: 'bad',
      knowledgeSyncedSha: 'k',
      catalogSyncedSha: 'c',
    })
  )
  const next = recordBuild({ commit: 'b', at: 9, file })
  assert.equal(next.result, 'ok')
  assert.equal(next.builtSha, 'b')
  assert.equal(next.error, null)
  assert.equal(next.failedSha, null)
  assert.equal(next.buildCompletedAt, 9)
  assert.equal(next.knowledgeSyncedSha, 'k')
})
