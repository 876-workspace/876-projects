import type { Config } from '@netlify/functions'
import { cronFunction } from '../../cron-function.mjs'

export default cronFunction('/internal/triage/wake')

export const config: Config = { schedule: '*/15 * * * *' }
