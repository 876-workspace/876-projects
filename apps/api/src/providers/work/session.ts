import { createAlertsResource } from './resources/alerts.js'
import { createCalendarsResource } from './resources/calendars.js'
import { createCalendarSubscriptionsResource } from './resources/calendar-subscriptions.js'
import { createEventParticipantsResource } from './resources/event-participants.js'
import { createEventsResource } from './resources/events.js'
import { createExportsResource } from './resources/exports.js'
import { createMyWorkResource } from './resources/my-work.js'
import { createRecurrenceRulesResource } from './resources/recurrence-rules.js'
import { createRemindersResource } from './resources/reminders.js'
import { createResourceWorkResource } from './resources/resource-work.js'
import { createSyncConnectionsResource } from './resources/sync-connections.js'
import { createSyncMappingsResource } from './resources/sync-mappings.js'
import { createTaskAssignmentsResource } from './resources/task-assignments.js'
import { createTaskLinksResource } from './resources/task-links.js'
import { createTaskListsResource } from './resources/task-lists.js'
import { createTasksResource } from './resources/tasks.js'
import {
  createWorkSessionRuntime,
  type WorkSessionClientOptions,
} from './runtime.js'

/** Creates the signed-in-user Work client: app credential + bearer token. */
export function create876WorkSessionClient(
  options: WorkSessionClientOptions = {}
) {
  const runtime = createWorkSessionRuntime(options)
  return {
    tasks: createTasksResource(runtime),
    taskLists: createTaskListsResource(runtime),
    taskLinks: createTaskLinksResource(runtime),
    taskAssignments: createTaskAssignmentsResource(runtime),
    reminders: createRemindersResource(runtime),
    recurrenceRules: createRecurrenceRulesResource(runtime),
    alerts: createAlertsResource(runtime),
    calendars: createCalendarsResource(runtime),
    calendarSubscriptions: createCalendarSubscriptionsResource(runtime),
    events: createEventsResource(runtime),
    eventParticipants: createEventParticipantsResource(runtime),
    myWork: createMyWorkResource(runtime),
    resourceWork: createResourceWorkResource(runtime),
    syncConnections: createSyncConnectionsResource(runtime),
    syncMappings: createSyncMappingsResource(runtime),
    exports: createExportsResource(runtime),
  }
}

export type WorkSessionClient = ReturnType<typeof create876WorkSessionClient>
export type { WorkSessionClientOptions } from './runtime.js'
