import assert from 'node:assert/strict'
import { test } from 'node:test'

import { verifyMigrationLedger } from '../migration-preflight.mjs'

const identityMigration = '20261013060000_project_identity'
const otherMigration = '20261013070000_other'
const originalChecksum =
  'f5ef93374489d08c1960e52b2ebcf86ba5a2c6bf2912ef2daab2a5c893d2e531'
const sanitizedChecksum =
  '2534dda3ffd905bdfa547feb098ee6fbca0c639d068c05ba75d0920d3557f8f5'
const candidate = new Map([
  [identityMigration, sanitizedChecksum],
  [otherMigration, 'a'.repeat(64)],
])
const identity = { name: identityMigration, checksum: sanitizedChecksum, complete: true }
const other = { name: otherMigration, checksum: candidate.get(otherMigration), complete: true }

test('accepts a fresh ledger with matching checksums and reports the approved historical exception', () => {
  assert.deepEqual(verifyMigrationLedger(candidate, [identity, other]), [])
  assert.deepEqual(
    verifyMigrationLedger(candidate, [{ ...identity, checksum: originalChecksum }, other]),
    [identityMigration]
  )
})

test('rejects the historical checksum for any other migration', () => {
  assert.throws(
    () => verifyMigrationLedger(candidate, [identity, { ...other, checksum: originalChecksum }]),
    /Unexpected ledger checksum for 20261013070000_other/
  )
})

test('rejects an unapproved identity ledger checksum or unsanitized candidate', () => {
  assert.throws(
    () => verifyMigrationLedger(candidate, [{ ...identity, checksum: other.checksum }, other]),
    /Unexpected ledger checksum for 20261013060000_project_identity/
  )
  const unsanitized = new Map(candidate).set(identityMigration, originalChecksum)
  assert.throws(
    () => verifyMigrationLedger(unsanitized, [{ ...identity, checksum: originalChecksum }, other]),
    /Unexpected candidate checksum/
  )
})

test('rejects unfinished, missing, unexpected, and duplicate ledger entries', () => {
  assert.throws(
    () => verifyMigrationLedger(candidate, [{ ...identity, complete: false }, other]),
    /Unfinished or rolled-back migration/
  )
  assert.throws(() => verifyMigrationLedger(candidate, [other]), /Migrations missing from ledger/)
  assert.throws(
    () => verifyMigrationLedger(candidate, [{ ...other, name: 'unknown' }]),
    /Unexpected or duplicate migration/
  )
  assert.throws(
    () => verifyMigrationLedger(candidate, [identity, identity, other]),
    /Unexpected or duplicate migration/
  )
})
