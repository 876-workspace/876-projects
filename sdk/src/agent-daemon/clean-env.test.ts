import { describe, expect, it } from 'vitest'

import { cleanDaemonEnv, dropSessionEnv } from './clean-env.js'

describe('cleanDaemonEnv', () => {
  it('strips CLAUDE_CODE_* and PROJECTS_WORKER_* by prefix while keeping explicit deployment settings', () => {
    expect(
      cleanDaemonEnv({
        PATH: '/usr/bin',
        HOME: '/home/dev',
        PROJECTS_DAEMON_DIR: '/tmp/d',
        CLAUDE_CODE_USE_VERTEX: '1',
        CLAUDE_CODE_USE_BEDROCK: '1',
        CLAUDE_CODE_USE_FOUNDRY: '1',
        CLAUDE_CODE_OAUTH_TOKEN: 'tok_host',
        CLAUDE_CODE_X: 'unlisted_session_var',
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
        CLAUDE_CODE_GIT_BASH_PATH: '/bin/bash',
        CLAUDE_CONFIG_DIR: '/home/dev/.claude',
        CLAUDE_SESSION_ID: 'cs_1',
        CLAUDE_ENV_FILE: '/tmp/claude.env',
        CLAUDE_CODE_SESSION_ID: 'ccs_1',
        CLAUDE_CODE_ENTRYPOINT: 'cli',
        CLAUDE_CODE_SSE_PORT: '1234',
        CLAUDE_CODE_EXECPATH: '/usr/bin/claude',
        CLAUDE_CODE_MODEL: 'sonnet',
        CLAUDE_CODE_EFFORT: 'medium',
        CLAUDECODE: '1',
        CODEX_HOME: '/home/dev/.codex-alt',
        PROJECTS_EXECUTION_ID: 'agex_1',
        PROJECTS_OFFLINE_EXECUTION_ID: 'offline_1',
        PROJECTS_WORKER_RUN_ID: 'run_1',
        UNSET: undefined,
      })
    ).toEqual({
      PATH: '/usr/bin',
      HOME: '/home/dev',
      PROJECTS_DAEMON_DIR: '/tmp/d',
      CLAUDE_CODE_USE_VERTEX: '1',
      CLAUDE_CODE_USE_BEDROCK: '1',
      CLAUDE_CODE_USE_FOUNDRY: '1',
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      CLAUDE_CODE_GIT_BASH_PATH: '/bin/bash',
      UNSET: undefined,
    })
  })
})

describe('dropSessionEnv', () => {
  it('removes session variables, tokens, and unknown CLAUDE_CODE_* vars in place while keeping explicit deployment settings', () => {
    const env: NodeJS.ProcessEnv = {
      PATH: '/usr/bin',
      CLAUDE_CODE_USE_VERTEX: '1',
      CLAUDE_CODE_USE_BEDROCK: '1',
      CLAUDE_CODE_USE_FOUNDRY: '1',
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      CLAUDE_CODE_GIT_BASH_PATH: '/bin/bash',
      CLAUDE_CODE_OAUTH_TOKEN: 'tok_session',
      CLAUDE_CODE_X: 'unlisted_session_var',
      CLAUDE_SESSION_ID: 'cs_1',
      CLAUDE_ENV_FILE: '/tmp/claude.env',
      CLAUDE_CODE_ENTRYPOINT: 'cli',
      PROJECTS_OFFLINE_EXECUTION_ID: 'offline_1',
      PROJECTS_WORKER_RUN_ID: 'run_1',
      CODEX_HOME: '/home/dev/.codex-alt',
    }
    dropSessionEnv(env)
    expect(env).toEqual({
      PATH: '/usr/bin',
      CLAUDE_CODE_USE_VERTEX: '1',
      CLAUDE_CODE_USE_BEDROCK: '1',
      CLAUDE_CODE_USE_FOUNDRY: '1',
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      CLAUDE_CODE_GIT_BASH_PATH: '/bin/bash',
    })
  })
})
