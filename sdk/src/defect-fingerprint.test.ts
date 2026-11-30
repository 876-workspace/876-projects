import { describe, expect, it } from 'vitest'

import {
  componentOf,
  computeDefectFingerprint,
  errorCodeOf,
  fingerprintFromText,
  normalizeCommand,
  normalizeFailureText,
} from './defect-fingerprint.js'

const REPO = 'git@github.com:876/projects.git'

describe('normalizeFailureText', () => {
  it.each([
    [
      'ids and uuids',
      'session 3f2a9c1e-5b7d-4e21-9a0c-1b2c3d4e5f60 failed for exec_abc12345def',
      'session <id> failed for <id>',
    ],
    [
      'timestamps',
      '2026-11-30T10:15:42.123Z error at 10:15:42 on 2026-11-30',
      '<time> error at <time> on <time>',
    ],
    ['pids', 'worker pid 48213 exited; PID=77', 'worker pid <n> exited; pid=<n>'],
    [
      'ports',
      'connect ECONNREFUSED 127.0.0.1:54321 and listening on port 3000',
      'connect econnrefused 127.0.0.1:<port> and listening on port <port>',
    ],
    [
      'line and column numbers',
      'apps/api/src/x.ts:128:17 and src/y.ts(40,2) at line 9',
      'apps/api/src/x.ts and src/y.ts at line <n>',
    ],
    ['hex hashes', 'commit 0dff5e4b1c2d3e4f broke it', 'commit <hash> broke it'],
    [
      'temporary paths',
      'ENOENT /tmp/vitest-abc123/out.json and /var/folders/ab/cd1234/T/x/y',
      'enoent <tmp> and <tmp>',
    ],
    [
      'ansi and harness wording',
      '\u001b[31m● Bash tool failed: tsc exited\u001b[0m',
      'tsc exited',
    ],
  ])('strips %s', (_name, input, expected) => {
    expect(normalizeFailureText(input)).toBe(expected)
  })

  it('keeps meaningful numbers and codes', () => {
    expect(normalizeFailureText('TS2345 and status 500')).toBe(
      'ts2345 and status 500'
    )
  })

  it('maps Linux and macOS absolute paths to one repository-relative path', () => {
    const linux = normalizeFailureText(
      'TypeError at /root/wt/plan-fleet-board/apps/api/src/a.ts:12:3'
    )
    const mac = normalizeFailureText(
      'TypeError at /Users/jo/code/projects/apps/api/src/a.ts:99:1'
    )
    const windows = normalizeFailureText(
      'TypeError at C:\\Users\\jo\\code\\projects\\apps\\api\\src\\a.ts:7:7'
    )
    expect(linux).toBe('typeerror at apps/api/src/a.ts')
    expect(mac).toBe(linux)
    expect(windows).toBe(linux)
  })
})

describe('normalizeCommand', () => {
  it('drops wrappers, env assignments and cd prefixes', () => {
    const plain = normalizeCommand(
      'vitest run --maxWorkers=1 src/modules/issue-claims'
    )
    expect(
      normalizeCommand(
        'cd /home/dev/projects/apps/api && NODE_OPTIONS=--max-old-space-size=2048 pnpm exec vitest run --maxWorkers=1 src/modules/issue-claims'
      )
    ).toBe(plain)
    expect(
      normalizeCommand(
        'eight76 heavy --class test -- vitest run --maxWorkers=1 src/modules/issue-claims'
      )
    ).toBe(plain)
  })
})

describe('errorCodeOf and componentOf', () => {
  it.each([
    ['error TS2345: Argument of type', 'TS2345'],
    ['Error: ENOENT: no such file', 'ENOENT'],
    ['PrismaClientKnownRequestError: P2002 unique', 'PrismaClientKnownRequestError'],
    ['code: ERR_MODULE_NOT_FOUND', 'ERR_MODULE_NOT_FOUND'],
    ['nothing recognisable here', null],
  ])('finds the code in %s', (text, code) => {
    expect(errorCodeOf(text)).toBe(code)
  })

  it.each([
    ['apps/api/src/a.ts', 'apps/api'],
    ['/Users/jo/code/projects/sdk/src/a.ts', 'sdk'],
    ['/root/wt/x/packages/ui/src/b.tsx', 'packages/ui'],
    ['README.md', ''],
  ])('component of %s', (path, component) => {
    expect(componentOf(path)).toBe(component)
  })
})

describe('computeDefectFingerprint', () => {
  it('matches one failure across machines and runs', () => {
    const onLinux = fingerprintFromText(
      REPO,
      "FAIL src/modules/issue-claims/issue-claim.service.test.ts > claims\nPrismaClientKnownRequestError: P2002 at /root/wt/a/apps/api/src/modules/issue-claims/issue-claim.service.ts:210:9 pid 4412 2026-11-30T10:00:00Z"
    )
    const onMac = fingerprintFromText(
      'https://github.com/876/projects',
      "FAIL src/modules/issue-claims/issue-claim.service.test.ts > claims\nPrismaClientKnownRequestError: P2002 at /Users/jo/dev/projects/apps/api/src/modules/issue-claims/issue-claim.service.ts:77:2 pid 99 2026-12-02T08:30:11Z"
    )
    expect(onMac.hash).toBe(onLinux.hash)
    expect(onLinux.hash).toMatch(/^df1:[0-9a-f]{12}$/)
    expect(onLinux.parts.component).toBe('apps/api')
    expect(onLinux.parts.errorCode).toBe('prismaclientknownrequesterror')
    expect(onLinux.normalized).toContain('github.com/876/projects')
  })

  it('separates different components, codes and targets', () => {
    const base = { repository: REPO, component: 'apps/api', errorCode: 'TS2345', target: 'tsc --noEmit' }
    const hash = computeDefectFingerprint(base).hash
    expect(computeDefectFingerprint({ ...base, component: 'sdk' }).hash).not.toBe(hash)
    expect(computeDefectFingerprint({ ...base, errorCode: 'TS2322' }).hash).not.toBe(hash)
    expect(computeDefectFingerprint({ ...base, target: 'vitest run' }).hash).not.toBe(hash)
    expect(computeDefectFingerprint({ ...base, repository: 'other/repo' }).hash).not.toBe(hash)
  })

  it('treats a bare command as the target', () => {
    const fingerprint = fingerprintFromText(REPO, 'pnpm exec tsc --noEmit')
    expect(fingerprint.parts.target).toBe('tsc --noemit')
    expect(fingerprint.parts.errorCode).toBe('')
  })

  it('uses the first normalized line when no code is named', () => {
    const one = fingerprintFromText(REPO, 'heap limit reached at 2026-11-30T10:00:00Z pid 12')
    const two = fingerprintFromText(REPO, 'heap limit reached at 2027-01-01T01:00:00Z pid 98')
    expect(one.hash).toBe(two.hash)
  })
})
