import { listTimeCells } from './time-entries.js'
import { done, type ReportExecutor } from './types.js'

export const timeDetailsExecutor: ReportExecutor = async (context) =>
  done({ rows: await listTimeCells(context) })
