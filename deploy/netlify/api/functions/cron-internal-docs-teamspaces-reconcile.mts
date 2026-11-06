import type { Config } from '@netlify/functions'
import { cronFunction } from '../../cron-function.mjs'

export default cronFunction('/internal/docs/teamspaces/reconcile')

export const config: Config = { schedule: '15 11 * * *' }
