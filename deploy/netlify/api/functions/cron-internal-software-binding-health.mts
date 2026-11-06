import type { Config } from '@netlify/functions'
import { cronFunction } from '../../cron-function.mjs'

export default cronFunction('/internal/software/binding-health')

export const config: Config = { schedule: '0 10 * * *' }
