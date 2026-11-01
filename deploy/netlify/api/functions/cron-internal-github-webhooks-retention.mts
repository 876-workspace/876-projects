import type { Config } from '@netlify/functions'
import { cronFunction } from '../../cron-function.mjs'

export default cronFunction('/internal/github/webhooks/retention')

export const config: Config = { schedule: '30 7 * * *' }
