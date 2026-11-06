import type { Config } from '@netlify/functions'
import { cronFunction } from '../../cron-function.mjs'

export default cronFunction('/internal/teams/group-bindings/reconcile')

export const config: Config = { schedule: '0 11 * * *' }
