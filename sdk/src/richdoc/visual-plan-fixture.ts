import { createSequentialId } from './fixtures.js'
import type { RichDoc, RichDocRichText } from './schema.js'

/**
 * Realistic Plan used to design and verify the Visual Plan reader. One
 * coherent project (moving report exports onto a background queue) written
 * with the existing blocks only. Deterministic IDs keep screenshots stable.
 */

type Mark = { type: 'bold' | 'italic' | 'strike' | 'code' }

function text(
  value: string,
  ...marks: Mark['type'][]
): RichDocRichText[number] {
  return marks.length > 0
    ? { type: 'text', text: value, marks: marks.map((type) => ({ type })) }
    : { type: 'text', text: value }
}

function rich(...nodes: (string | RichDocRichText[number])[]): RichDocRichText {
  return nodes.map((node) => (typeof node === 'string' ? text(node) : node))
}

export function createVisualPlanFixture(
  createId: () => string = createSequentialId('blk_vp')
): RichDoc {
  const check = (
    value: string | RichDocRichText,
    status: string
  ): Record<string, unknown> => ({
    id: createId(),
    content: typeof value === 'string' ? rich(value) : value,
    status,
  })
  const h = (level: number, value: string) => ({
    id: createId(),
    type: 'heading',
    data: { level, content: rich(value) },
  })
  const p = (...nodes: (string | RichDocRichText[number])[]) => ({
    id: createId(),
    type: 'paragraph',
    data: { content: rich(...nodes) },
  })

  const blocks: Record<string, unknown>[] = [
    p(
      'Report exports currently run inside the web request. Anything over ',
      text('40 MB', 'bold'),
      ' times out at the proxy, and the retry button starts the whole export again. This plan moves exports to a ',
      text('background queue', 'italic'),
      ' with resumable downloads, tracked in ',
      {
        type: 'text',
        text: 'the exports guide',
        marks: [{ type: 'link', href: 'https://example.com/docs/exports' }],
      },
      '. Owner: ',
      { type: 'mention', userId: 'user_ada', label: 'Ada' },
      '.'
    ),
    {
      id: createId(),
      type: 'callout',
      data: {
        tone: 'info',
        title: rich('Scope'),
        content: rich(
          'CSV and PDF exports only. Scheduled email reports stay on the existing cron path.'
        ),
      },
    },
    {
      id: createId(),
      type: 'reference',
      data: {
        targetType: 'issue',
        targetId: 'iss_exports_1',
        fallback: {
          title: 'Export times out for large workspaces',
          summary: 'Reported by three customers in October.',
        },
      },
    },
    {
      id: createId(),
      type: 'dependency',
      data: {
        targetType: 'goal',
        targetId: 'goal_reliability',
        kind: 'blocked-by',
        fallbackTitle: 'Reliability: p95 under 2s',
        note: rich(
          'Needs the shared worker pool owned by ',
          text('infra', 'code'),
          '.'
        ),
      },
    },

    h(2, 'Why now'),
    {
      id: createId(),
      type: 'comparison',
      data: {
        title: rich('Where the export runs'),
        columns: [
          {
            heading: rich('In request (today)'),
            items: [
              rich('No new infrastructure'),
              rich('Times out above ', text('40 MB', 'code')),
              rich('Retry restarts from zero'),
            ],
          },
          {
            heading: rich('Queue worker'),
            items: [
              rich('Streams to storage, no proxy limit'),
              rich('Resumes from the last page'),
              rich('Adds a worker and a status table'),
            ],
          },
          {
            heading: rich('Third-party exporter'),
            items: [
              rich('Fastest to ship'),
              rich('Customer data leaves 876'),
              rich('Per-export pricing'),
            ],
          },
        ],
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'metric.row',
        version: 1,
        data: {
          metrics: [
            { label: 'Export timeouts', value: 47, delta: 12 },
            { label: 'Exports over 40 MB', value: 6 },
            { label: 'Avg export time', value: 42, unit: 's' },
          ],
        },
        projection: {
          title: 'Export strain',
          text: 'Export timeouts: 47 (+12)\nExports over 40 MB: 6\nAvg export time: 42 s',
        },
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'chart.line',
        version: 1,
        caption: 'Export timeouts per week',
        evidence: { kind: 'illustrative' },
        data: {
          xAxis: { type: 'category', label: 'Week' },
          yAxis: { label: 'Timeouts' },
          series: [
            {
              id: 'timeouts',
              name: 'Export timeouts',
              points: [
                { x: 'Week 1', y: 8 },
                { x: 'Week 2', y: 11 },
                { x: 'Week 3', y: 9 },
                { x: 'Week 4', y: 14 },
                { x: 'Week 5', y: 18 },
                { x: 'Week 6', y: 23 },
              ],
            },
          ],
        },
        projection: {
          title: 'Export timeouts',
          text: 'Export timeouts: Week 1, 8\nWeek 2, 11\nWeek 3, 9\nWeek 4, 14\nWeek 5, 18\nWeek 6, 23',
        },
      },
    },
    {
      id: createId(),
      type: 'decision',
      data: {
        title: rich('Run exports on the existing ', text('job queue', 'code')),
        status: 'accepted',
        content: rich(
          'A new worker pool would duplicate retry and rate-limit handling that the job queue already owns. Exports become one more job type.'
        ),
        decidedBy: 'Ada',
        decidedAt: 1793145600,
      },
    },
    {
      id: createId(),
      type: 'decision',
      data: {
        title: rich('Keep the proxy timeout at 60s'),
        status: 'proposed',
        content: rich(
          'Raising it hides the problem for large exports and costs capacity for every other route.'
        ),
        options: [
          { id: 'keep', label: 'Keep 60 seconds' },
          { id: 'raise', label: 'Raise the timeout' },
        ],
      },
    },

    h(2, 'Design'),
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'chart.bar',
        version: 1,
        caption: 'Export duration by size',
        evidence: { kind: 'estimated', source: 'Prototype' },
        width: 'wide',
        data: {
          categories: ['Small', 'Medium', 'Large'],
          series: [
            { id: 'current', name: 'Current (seconds)', values: [4, 25, 60] },
            { id: 'queue', name: 'Queue (seconds)', values: [3, 12, 35] },
          ],
        },
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'chart.pie',
        version: 1,
        caption: 'Expected export formats',
        evidence: { kind: 'illustrative' },
        data: {
          segments: [
            { label: 'CSV', value: 75 },
            { label: 'PDF', value: 25 },
          ],
        },
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'diagram.flow',
        version: 1,
        caption: 'Queued export lifecycle',
        data: {
          nodes: [
            { id: 'request', label: 'Request', kind: 'actor' },
            { id: 'queue', label: 'Queue', kind: 'store' },
            { id: 'worker', label: 'Worker', kind: 'service' },
          ],
          edges: [
            { from: 'request', to: 'queue', label: 'Enqueue' },
            { from: 'queue', to: 'worker', label: 'Dispatch' },
          ],
        },
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'code.file-tree',
        version: 1,
        caption: 'Implementation surface',
        data: {
          root: 'projects',
          entries: [
            {
              path: 'src/server/exports/export-job.ts',
              kind: 'file',
              change: 'added',
            },
            {
              path: 'src/server/jobs/registry.ts',
              kind: 'file',
              change: 'changed',
            },
            {
              path: 'src/server/exports/sync.ts',
              kind: 'file',
              change: 'removed',
            },
          ],
        },
      },
    },
    {
      id: createId(),
      type: 'architecture',
      data: {
        title: rich('Export flow'),
        summary: rich(
          'The browser only polls status and downloads the finished file.'
        ),
        nodes: [
          { key: 'user', label: 'Analyst', kind: 'actor' },
          { key: 'web', label: 'Web app', kind: 'service' },
          { key: 'api', label: 'Exports API', kind: 'service' },
          { key: 'queue', label: 'Job queue', kind: 'store' },
          { key: 'worker', label: 'Export worker', kind: 'service' },
          { key: 'db', label: 'Reports database', kind: 'store' },
          { key: 'files', label: 'Object storage', kind: 'store' },
          { key: 'mail', label: 'Email provider', kind: 'external' },
        ],
        flows: [
          { from: 'user', to: 'web', label: 'Request export' },
          { from: 'web', to: 'api', label: 'POST /exports' },
          { from: 'api', to: 'queue', label: 'Enqueue job' },
          { from: 'queue', to: 'worker', label: 'Dispatch' },
          { from: 'worker', to: 'db', label: 'Read pages' },
          { from: 'worker', to: 'files', label: 'Write file' },
          { from: 'worker', to: 'mail', label: 'Notify when done' },
          { from: 'web', to: 'api', label: 'Poll status' },
          { from: 'web', to: 'files', label: 'Download' },
        ],
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'diagram.states',
        version: 1,
        caption: 'Export job states',
        data: {
          states: [
            { id: 'queued', label: 'Queued' },
            { id: 'running', label: 'Running' },
            { id: 'failed', label: 'Failed' },
            { id: 'complete', label: 'Complete', terminal: true },
          ],
          transitions: [
            { from: 'queued', to: 'running', event: 'Dispatch' },
            { from: 'running', to: 'complete', event: 'Finish' },
            { from: 'running', to: 'failed', event: 'Error' },
            { from: 'failed', to: 'running', event: 'Retry' },
          ],
          initial: 'queued',
        },
        projection: {
          title: 'Export job states',
          text: 'queued: Queued (initial)\nrunning: Running\nfailed: Failed\ncomplete: Complete (terminal)\nqueued → running: Dispatch\nrunning → complete: Finish\nrunning → failed: Error\nfailed → running: Retry',
        },
      },
    },
    {
      id: createId(),
      type: 'api-sample',
      data: {
        title: rich('Create an export'),
        method: 'POST',
        endpoint: '/api/v1/exports',
        language: 'json',
        request:
          '{\n  "report": "invoices",\n  "format": "csv",\n  "range": { "start": "2026-01-01", "end": "2026-09-30" }\n}',
        response:
          '{\n  "id": "exp_01JC8M2",\n  "status": "queued",\n  "statusUrl": "/api/v1/exports/exp_01JC8M2"\n}',
      },
    },
    {
      id: createId(),
      type: 'code',
      data: {
        language: 'ts',
        filename: 'src/server/exports/export-job.ts',
        source: [
          'export async function runExportJob(job: ExportJob) {',
          '  const cursor = job.cursor ?? null',
          '  for await (const page of readReportPages(job.report, cursor)) {',
          '    await job.sink.write(page.rows)',
          '    await job.checkpoint(page.cursor) // resume point if the worker restarts',
          '  }',
          '  return job.sink.finish()',
          '}',
        ].join('\n'),
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'code.diff',
        version: 1,
        caption: 'The export route answers 202 and hands off',
        data: {
          file: 'src/server/exports/routes.ts',
          language: 'ts',
          before: [
            'export async function createExport(req, res) {',
            '  const rows = await readReport(req.body.report)',
            "  res.setHeader('content-type', 'text/csv')",
            '  res.send(toCsv(rows))',
            '}',
          ].join('\n'),
          after: [
            'export async function createExport(req, res) {',
            '  const job = await enqueueExportJob(req.body.report)',
            '  res.status(202).json({',
            '    id: job.id,',
            '    statusUrl: `/api/v1/exports/${job.id}`,',
            '  })',
            '}',
          ].join('\n'),
        },
        projection: {
          title: 'Queue the export',
          text: "src/server/exports/routes.ts\n export async function createExport(req, res) {\n-   const rows = await readReport(req.body.report)\n-   res.setHeader('content-type', 'text/csv')\n-   res.send(toCsv(rows))\n+   const job = await enqueueExportJob(req.body.report)\n+   res.status(202).json({\n+     id: job.id,\n+     statusUrl: `/api/v1/exports/${job.id}`,\n+   })\n }",
        },
      },
    },
    {
      id: createId(),
      type: 'code-reference',
      data: {
        repository: 'projects',
        ref: 'main',
        path: 'src/server/jobs/registry.ts',
        startLine: 42,
        endLine: 58,
        symbol: 'registerJobType',
        fallback: {
          title: 'Where job types register',
          snippet: 'registerJobType("export", runExportJob)',
        },
      },
    },
    {
      id: createId(),
      type: 'table',
      data: {
        columns: [
          { header: rich('Table'), align: 'left' },
          { header: rich('Change'), align: 'left' },
          { header: rich('Rows (est.)'), align: 'right' },
          { header: rich('Index'), align: 'left' },
          { header: rich('Owner'), align: 'left' },
          { header: rich('Backfill'), align: 'left' },
        ],
        rows: [
          {
            cells: [
              rich(text('export_jobs', 'code')),
              rich('New'),
              rich('2M / yr'),
              rich('(workspace_id, created_at)'),
              rich('Platform'),
              rich('None'),
            ],
          },
          {
            cells: [
              rich(text('export_files', 'code')),
              rich('New'),
              rich('2M / yr'),
              rich('(job_id)'),
              rich('Platform'),
              rich('None'),
            ],
          },
          {
            cells: [
              rich(text('reports', 'code')),
              rich('Add ', text('last_exported_at', 'code')),
              rich('140k'),
              rich('None'),
              rich('Reporting'),
              rich('Null until first export'),
            ],
          },
        ],
        caption: rich(
          'Schema changes, ',
          text('estimates', 'italic'),
          ' from October volumes'
        ),
      },
    },
    {
      id: createId(),
      type: 'before-after',
      data: {
        title: rich('Retry behaviour'),
        before: {
          label: 'Today',
          content: rich(
            'A failed export returns a 504 and the user starts again from page one.'
          ),
        },
        after: {
          label: 'With the queue',
          content: rich(
            'The job resumes from its last ',
            text('checkpoint', 'code'),
            ' and the user sees progress, not an error.'
          ),
        },
      },
    },

    h(2, 'Delivery'),
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'work.issues',
        version: 1,
        caption: 'Tracked implementation issues',
        data: {
          issues: [
            { id: 'iss_exports_1', label: 'Export queue and status endpoint' },
            { id: 'iss_exports_2', label: 'Streaming CSV and PDF writer' },
            { id: 'iss_exports_3', label: 'Download button polling and retry' },
          ],
        },
        projection: {
          title: 'Tracked implementation issues',
          text: 'iss_exports_1: Export queue and status endpoint\niss_exports_2: Streaming CSV and PDF writer\niss_exports_3: Download button polling and retry',
        },
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'work.dependencies',
        version: 1,
        caption: 'Delivery dependency order',
        data: {
          issues: [
            { id: 'iss_exports_1', label: 'Export queue' },
            { id: 'iss_exports_2', label: 'Streaming writer' },
            { id: 'iss_exports_3', label: 'Web download button' },
          ],
          edges: [
            {
              from: 'iss_exports_1',
              to: 'iss_exports_2',
              label: 'prerequisite',
            },
            {
              from: 'iss_exports_2',
              to: 'iss_exports_3',
              label: 'prerequisite',
            },
          ],
        },
        projection: {
          title: 'Delivery dependency order',
          text: 'iss_exports_1: Export queue\niss_exports_2: Streaming writer\niss_exports_3: Web download button\niss_exports_1 → iss_exports_2: prerequisite\niss_exports_2 → iss_exports_3: prerequisite',
        },
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'pr.status',
        version: 1,
        caption: 'Active pull request',
        data: {
          id: 'pr_exports_queue',
          label: 'PR #104: Background export queue and worker pipeline',
        },
        projection: {
          title: 'Active pull request',
          text: 'pr_exports_queue: PR #104: Background export queue and worker pipeline',
        },
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'run.progress',
        version: 1,
        caption: 'Active delivery run',
        data: {
          id: 'run_exports_pipeline',
          label: 'Run #42: Worker pipeline verification',
        },
        projection: {
          title: 'Active delivery run',
          text: 'run_exports_pipeline: Run #42: Worker pipeline verification',
        },
      },
    },
    {
      id: createId(),
      type: 'implementation-sequence',
      data: {
        title: rich('Build order'),
        steps: [
          {
            label: rich(
              'Add ',
              text('export_jobs', 'code'),
              ' and the status endpoint'
            ),
            detail: rich('Migration, model and a read-only API.'),
            status: 'done',
          },
          {
            label: rich('Register the export job type'),
            detail: rich('Wraps the current CSV writer; PDF follows.'),
            status: 'active',
          },
          {
            label: rich('Move the web button to polling'),
            detail: rich('Show progress and a download link.'),
            status: 'pending',
          },
          {
            label: rich('Remove the in-request path'),
            status: 'pending',
          },
        ],
      },
    },
    {
      id: createId(),
      type: 'timeline',
      data: {
        title: rich('Rollout'),
        entries: [
          {
            label: rich('Internal workspaces'),
            at: 1791936000,
            status: 'done',
          },
          { label: rich('10% of customers'), at: 1793664000, status: 'active' },
          { label: rich('All customers'), at: 1795478400, status: 'upcoming' },
          { label: rich('Delete the in-request path'), status: 'upcoming' },
        ],
      },
    },
    {
      id: createId(),
      type: 'change-summary',
      data: {
        title: rich('What changes for users'),
        changes: [
          {
            kind: 'added',
            summary: rich(
              'Export progress and a ',
              text('Download', 'bold'),
              ' link'
            ),
          },
          {
            kind: 'added',
            summary: rich('Email when a large export finishes'),
          },
          {
            kind: 'changed',
            summary: rich('Export button returns immediately'),
          },
          { kind: 'fixed', summary: rich('504 on exports over 40 MB') },
          {
            kind: 'removed',
            summary: rich('The synchronous download endpoint'),
          },
        ],
      },
    },

    h(2, 'Risks and open questions'),
    {
      id: createId(),
      type: 'risk',
      data: {
        title: rich('Worker memory on wide reports'),
        severity: 'high',
        content: rich(
          'Reports with 200+ columns buffered a full page in the prototype and hit the memory limit.'
        ),
        mitigation: rich(
          'Stream rows and cap the page size at ',
          text('2,000', 'bold'),
          '.'
        ),
      },
    },
    {
      id: createId(),
      type: 'risk',
      data: {
        title: rich('Orphaned files'),
        severity: 'low',
        content: rich('Cancelled exports can leave partial files behind.'),
      },
    },
    {
      id: createId(),
      type: 'assumption',
      data: {
        kind: 'assumption',
        status: 'confirmed',
        content: rich('The job queue can run tasks longer than 10 minutes.'),
      },
    },
    {
      id: createId(),
      type: 'assumption',
      data: {
        kind: 'unknown',
        status: 'open',
        content: rich('Do customers need exports kept for longer than 7 days?'),
      },
    },

    h(2, 'Explanations and choices'),
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'model.scenarios',
        version: 1,
        data: {
          inputs: [
            {
              id: 'size',
              label: 'Export size',
              options: [
                { id: 'small', label: 'Small' },
                { id: 'large', label: 'Large' },
              ],
            },
          ],
          outcomes: [
            {
              when: { size: 'small' },
              metrics: [{ label: 'Queue', value: 'Short' }],
            },
            {
              when: { size: 'large' },
              metrics: [{ label: 'Queue', value: 'Long' }],
            },
          ],
        },
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'explainer.steps',
        version: 1,
        data: {
          steps: [
            { title: 'Queue', body: 'Create the export job.' },
            { title: 'Run', body: 'Process the export.' },
          ],
        },
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'decision.tradeoffs',
        version: 1,
        data: {
          criteria: [{ id: 'cost', label: 'Cost' }],
          options: [
            {
              label: 'Queue',
              ratings: [{ criterion: 'cost', rating: 'strong' }],
            },
            {
              label: 'Inline',
              ratings: [{ criterion: 'cost', rating: 'weak' }],
            },
          ],
        },
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'diagram.sequence',
        version: 1,
        data: {
          actors: [
            { id: 'client', label: 'Client' },
            { id: 'worker', label: 'Worker' },
          ],
          messages: [{ from: 'client', to: 'worker', label: 'Start export' }],
        },
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'data.schema',
        version: 1,
        data: {
          models: [
            {
              id: 'job',
              label: 'Job',
              fields: [{ name: 'id', type: 'string', key: true }],
            },
            {
              id: 'file',
              label: 'File',
              fields: [{ name: 'jobId', type: 'string' }],
            },
          ],
          relationships: [{ from: 'job', to: 'file', label: 'produces' }],
        },
      },
    },
    h(2, 'Acceptance and verification'),
    {
      id: createId(),
      type: 'acceptance-criteria',
      data: {
        items: [
          check('A 200 MB export completes without a timeout', 'passed'),
          check('A killed worker resumes from its last checkpoint', 'pending'),
          check(
            'Users see progress within 2 seconds of clicking Export',
            'passed'
          ),
          check('PDF exports match the current layout', 'waived'),
        ],
      },
    },
    {
      id: createId(),
      type: 'verification',
      data: {
        items: [
          check(
            rich(text('pnpm test:api', 'code'), ' export job suite'),
            'passed'
          ),
          check('Load test at 20 concurrent exports', 'failed'),
          check('Browser test for the polling button', 'pending'),
          check('Legacy endpoint removal check', 'skipped'),
        ],
      },
    },
  ]
  return {
    schema: '876.richdoc',
    version: 1,
    blocks: blocks as RichDoc['blocks'],
  }
}
