/**
 * @deprecated Time tracking in 876 Projects is superseded by the shared Time
 * service (`apps/time-api` + `@876/time`).
 *
 * The host (`apps/projects`) reads/writes exclusively through `@876/time`
 * with context `projects/work-item|project/<id>` and parent
 * `project/<projectId>`. These routes/tables are unused by the host.
 *
 * Tables are kept with no destructive migration. Removal condition: after all
 * environments backfilled and one release on Time.
 */
export * from './time.routes.js'
export * from './time.service.js'
export * from './time.schemas.js'
export * from './time.serializers.js'
