import type { z } from 'zod'
import type * as contracts from '@876/projects/host-contracts/time'
import { providers } from '../../providers/index.js'
import type { HostContext } from './host-context.js'

export function entriesList(
  args: z.output<typeof contracts.entriesListArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).entries.list(...args)
}

export function entriesRetrieve(
  args: z.output<typeof contracts.entriesRetrieveArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).entries.retrieve(...args)
}

export function entriesCreate(
  args: z.output<typeof contracts.entriesCreateArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).entries.create(...args)
}

export function entriesUpdate(
  args: z.output<typeof contracts.entriesUpdateArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).entries.update(...args)
}

export function entriesDelete(
  args: z.output<typeof contracts.entriesDeleteArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).entries.delete(...args)
}

export function timersRetrieve(
  args: z.output<typeof contracts.timersRetrieveArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).timers.retrieve(...args)
}

export function timersStart(
  args: z.output<typeof contracts.timersStartArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).timers.start(...args)
}

export function timersStop(
  args: z.output<typeof contracts.timersStopArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).timers.stop(...args)
}

export function timersDiscard(
  args: z.output<typeof contracts.timersDiscardArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).timers.discard(...args)
}

export function timesheetsList(
  args: z.output<typeof contracts.timesheetsListArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).timesheets.list(...args)
}

export function timesheetsRetrieve(
  args: z.output<typeof contracts.timesheetsRetrieveArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).timesheets.retrieve(...args)
}

export function timesheetsCreate(
  args: z.output<typeof contracts.timesheetsCreateArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).timesheets.create(...args)
}

export function timesheetsSubmit(
  args: z.output<typeof contracts.timesheetsSubmitArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).timesheets.submit(...args)
}

export function timesheetsRecall(
  args: z.output<typeof contracts.timesheetsRecallArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).timesheets.recall(...args)
}

export function timesheetsApprove(
  args: z.output<typeof contracts.timesheetsApproveArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).timesheets.approve(...args)
}

export function timesheetsReject(
  args: z.output<typeof contracts.timesheetsRejectArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).timesheets.reject(...args)
}

export function timesheetEventsList(
  args: z.output<typeof contracts.timesheetEventsListArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).timesheetEvents.list(...args)
}

export function summariesRetrieve(
  args: z.output<typeof contracts.summariesRetrieveArgsSchema>,
  context: HostContext
) {
  return providers.time.createClient(context).summaries.retrieve(...args)
}
