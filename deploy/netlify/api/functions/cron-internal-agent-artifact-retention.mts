import type { Config } from '@netlify/functions'
import { cronFunction } from '../../cron-function.mjs'

export default cronFunction('/internal/agent-artifact-retention')

export const config: Config = { schedule: '0 8 * * *' }
