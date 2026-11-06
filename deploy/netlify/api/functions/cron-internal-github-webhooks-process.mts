import type { Config } from '@netlify/functions'
import { cronFunction } from '../../cron-function.mjs'

export default cronFunction('/internal/github/webhooks/process')

export const config: Config = { schedule: '0 7 * * *' }
