// Both Vercel projects build from the repository root.
// Set PROJECTS_DEPLOY_TARGET=api only on the API deployment.
const api = process.env.PROJECTS_DEPLOY_TARGET === 'api'

export const config = api
  ? {
      framework: 'express',
      buildCommand: 'pnpm build:api',
      crons: [
        {
          path: '/internal/cycles/schedule',
          schedule: '0 * * * *',
        },
        {
          path: '/internal/delivery/reconcile',
          schedule: '0 9 * * *',
        },
        {
          path: '/internal/software/binding-health',
          schedule: '0 10 * * *',
        },
        {
          path: '/internal/reconciliation/drain',
          schedule: '0 9 * * *',
        },
        {
          path: '/internal/issues/archive-retention',
          schedule: '20 6 * * *',
        },
        {
          path: '/internal/issues/close-stale',
          schedule: '40 6 * * *',
        },
        {
          path: '/internal/automation/drain',
          schedule: '0 6 * * *',
        },
        {
          path: '/internal/teams/group-bindings/reconcile',
          schedule: '0 11 * * *',
        },
        {
          path: '/internal/docs/teamspaces/reconcile',
          schedule: '15 11 * * *',
        },
        {
          path: '/internal/github/webhooks/process',
          schedule: '0 7 * * *',
        },
        {
          path: '/internal/github/webhooks/retention',
          schedule: '30 7 * * *',
        },
        {
          path: '/internal/agent-artifact-retention',
          schedule: '0 8 * * *',
        },
        {
          path: '/internal/updates/weekly-digest',
          schedule: '15 8 * * *',
        },
        {
          path: '/internal/updates/reminders',
          schedule: '0 8 * * *',
        },
        {
          path: '/internal/ai-catalog/sync',
          schedule: '17 * * * *',
        },
      ],
    }
  : { framework: 'nextjs', buildCommand: 'pnpm build:next' }
