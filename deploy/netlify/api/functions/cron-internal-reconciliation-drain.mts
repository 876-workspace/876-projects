import type { Config } from '@netlify/functions'
import { cronFunction } from '../../cron-function.mjs'

export default cronFunction('/internal/reconciliation/drain')

export const config: Config = { schedule: '0 9 * * *' }
