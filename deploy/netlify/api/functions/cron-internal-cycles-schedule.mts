import type { Config } from '@netlify/functions'
import { cronFunction } from '../../cron-function.mjs'

export default cronFunction('/internal/cycles/schedule')

export const config: Config = { schedule: '0 * * * *' }
