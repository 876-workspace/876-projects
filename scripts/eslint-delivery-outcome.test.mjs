import { RuleTester } from 'eslint'
import plugin from './eslint-delivery-outcome.mjs'

new RuleTester().run('run-outcome', plugin.rules['run-outcome'], {
  valid: [
    'isSuccessfulRun(run)',
    'isTerminalRun(run)',
    "task.status === 'completed'",
    "run.result === 'completed'",
  ],
  invalid: [
    { code: "run.status === 'completed'", errors: [{ messageId: 'outcome' }] },
    {
      code: "item.run.status !== 'completed'",
      errors: [{ messageId: 'outcome' }],
    },
  ],
})
