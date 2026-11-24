import { describe, expect, it } from 'vitest'

import { cleanDaemonEnv } from './clean-env.js'

describe('cleanDaemonEnv', () => {
  it('drops the session variables a daemon must not pass to its workers', () => {
    expect(
      cleanDaemonEnv({
        PATH: '/usr/bin',
        HOME: '/root',
        PROJECTS_DAEMON_DIR: '/tmp/d',
        CLAUDE_CONFIG_DIR: '/root/.claude',
        CLAUDE_CODE_ENTRYPOINT: 'cli',
        CLAUDECODE: '1',
        CODEX_HOME: '/root/.codex2',
        PROJECTS_EXECUTION_ID: 'agex_1',
        PROJECTS_WORKER_RUN_ID: 'run_1',
        UNSET: undefined,
      })
    ).toEqual({
      PATH: '/usr/bin',
      HOME: '/root',
      PROJECTS_DAEMON_DIR: '/tmp/d',
      UNSET: undefined,
    })
  })
})
