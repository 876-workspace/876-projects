import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PlanDocumentKind, PlanImportInput } from '@876/projects'
import { parsePlanningFolder } from '@876/projects/planning-folder'
import {
  formatBriefFile,
  formatBriefNotesFile,
  formatDecisionFile,
  plansCollectionCommand,
  plansExportCommand,
  plansImportCommand,
  plansReconcileCommand,
  readFolder,
  toKebabTitle,
} from './plans.js'
import { runCli } from './cli.js'
import type { HostEnvironment } from './env.js'
import type { DelegationApi } from './daemon/delegations.js'

const emptyDocuments = {
  created: 0,
  updated: 0,
  unchanged: 0,
  notUploaded: [],
}

type StoredDocument = {
  id: string
  path: string
  kind: PlanDocumentKind
  body: string
}

function mockDocumentReads(documents: StoredDocument[] = []) {
  return {
    list: vi.fn().mockImplementation(async () => ({
      data: {
        object: 'list',
        data: documents.map(({ body, ...document }) => ({
          ...document,
          planId: 'pln_1',
          title: document.path,
          byteSize: Buffer.byteLength(body, 'utf8'),
          updatedAt: 1700000000,
        })),
      },
      error: null,
    })),
    get: vi
      .fn()
      .mockImplementation(
        async (_org: string, _planId: string, documentPath: string) => ({
          data: documents.find((document) => document.path === documentPath),
          error: null,
        })
      ),
  }
}

describe('Planning folder CLI (eight76 plans)', () => {
  let tempDir: string

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eight76-plans-test-'))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true })
    }
  })

  describe('1. readFolder', () => {
    it('collects text files with relative forward-slash paths, skipping tools, hidden folders, dependencies and files over 512 KB', () => {
      // Normal files
      fs.writeFileSync(path.join(tempDir, 'plan.md'), '# Plan\n', 'utf8')
      fs.mkdirSync(path.join(tempDir, 'briefs'), { recursive: true })
      fs.writeFileSync(
        path.join(tempDir, 'briefs', '01-api.md'),
        '# Brief 1\n',
        'utf8'
      )
      fs.mkdirSync(path.join(tempDir, 'decisions'), { recursive: true })
      fs.writeFileSync(
        path.join(tempDir, 'decisions', 'D01-choice.md'),
        '# D01\n',
        'utf8'
      )
      fs.writeFileSync(
        path.join(tempDir, 'manifest.json'),
        JSON.stringify({ schemaVersion: 1, importedAt: 12345 }),
        'utf8'
      )

      // Skipped folders
      fs.mkdirSync(path.join(tempDir, 'tools'), { recursive: true })
      fs.writeFileSync(
        path.join(tempDir, 'tools', 'tool.md'),
        'tools content',
        'utf8'
      )
      fs.mkdirSync(path.join(tempDir, '.hidden'), { recursive: true })
      fs.writeFileSync(
        path.join(tempDir, '.hidden', 'secret.md'),
        'hidden content',
        'utf8'
      )
      fs.mkdirSync(path.join(tempDir, 'node_modules'), { recursive: true })
      fs.writeFileSync(
        path.join(tempDir, 'node_modules', 'dep.md'),
        'node dep',
        'utf8'
      )

      // Skipped files
      fs.writeFileSync(path.join(tempDir, 'image.png'), 'binary', 'utf8')
      fs.writeFileSync(path.join(tempDir, 'doc.txt'), 'text', 'utf8')

      // Large file (> 512 KB)
      const largeContent = 'x'.repeat(512 * 1024 + 1)
      fs.writeFileSync(path.join(tempDir, 'large.md'), largeContent, 'utf8')

      const files = readFolder(tempDir)
      const paths = files.map((f) => f.path)

      expect(paths).toEqual([
        'briefs/01-api.md',
        'decisions/D01-choice.md',
        'doc.txt',
        'manifest.json',
        'plan.md',
      ])

      // Forward slashes verified
      for (const p of paths) {
        expect(p).not.toContain('\\')
      }
    })

    it('includes all six extensions and checks the byte limit before reading contents', () => {
      const contents: Record<string, string> = {
        'runbook.md': '# Runbook\r\n',
        'research/notes.txt': 'Notes\n',
        'research/data.json': '{"result":true}\n',
        'guidance/settings.yaml': 'enabled: true\n',
        'guidance/settings.yml': 'enabled: false\n',
        'references/results.CSV': 'a,b\n1,2\n',
        'research/limit.txt': 'é'.repeat(256 * 1024),
        'research/over.txt': 'é'.repeat(256 * 1024) + 'x',
        'references/diagram.png': 'binary',
        'research/tools/note.md': 'ignored',
        'tools/watch.sh': 'ignored',
      }
      for (const [filePath, content] of Object.entries(contents)) {
        fs.mkdirSync(path.dirname(path.join(tempDir, filePath)), {
          recursive: true,
        })
        fs.writeFileSync(path.join(tempDir, filePath), content)
      }
      const read = vi.spyOn(fs, 'readFileSync')
      const oversized: string[] = []
      const files = readFolder(tempDir, tempDir, oversized)
      expect(files.map((file) => file.path)).toEqual([
        'guidance/settings.yaml',
        'guidance/settings.yml',
        'references/results.CSV',
        'research/data.json',
        'research/limit.txt',
        'research/notes.txt',
        'runbook.md',
      ])
      expect(oversized).toEqual(['research/over.txt'])
      expect(read.mock.calls.map(([filePath]) => filePath)).not.toContain(
        path.join(tempDir, 'research/over.txt')
      )
    })

    it('enforces 500 file cap with exact message', () => {
      fs.mkdirSync(path.join(tempDir, 'many'), { recursive: true })
      for (let i = 0; i <= 500; i++) {
        fs.writeFileSync(
          path.join(tempDir, 'many', `file-${i}.md`),
          `file ${i}`,
          'utf8'
        )
      }

      expect(() => readFolder(tempDir)).toThrow(
        `Too many files in ${tempDir} (more than 500).`
      )
    })
  })

  describe('2. eight76 plans import', () => {
    it('reports violations in different import groups before sending any writes', async () => {
      fs.writeFileSync(path.join(tempDir, 'plan.md'), '# P10: Apply storage migrations\n')
      fs.mkdirSync(path.join(tempDir, 'briefs'), { recursive: true })
      fs.writeFileSync(path.join(tempDir, 'briefs', '01-work.md'), '# Storage Wave 3\n')
      // Real imports split this folder into multiple requests.
      for (let phase = 2; phase < 20; phase++)
        fs.writeFileSync(
          path.join(tempDir, 'briefs', `${String(phase).padStart(2, '0')}-work.md`),
          `# Phase ${phase}: Apply storage quotas\n`
        )
      fs.writeFileSync(path.join(tempDir, 'briefs', '20-work.md'), '---\ntitle: Apply quotas\n---\n\n`briefs/01-work.md`')

      const create = vi.fn()
      const list = vi.fn()
      const api = {
        organizationId: 'org_1',
        projects: { projects: { list }, delivery: { planImports: { create } } },
      } as unknown as DelegationApi
      const printed: string[] = []
      const code = await plansImportCommand(
        [tempDir, '--project', 'TEST', '--goal', 'G2: Storage access'],
        { api, cwd: tempDir, print: (line) => printed.push(line) }
      )

      expect(code).toBe(1)
      expect(printed).toEqual([
        expect.stringContaining('Could not import'),
        'plan.md: TITLE_LABEL_CODE: remove "P10:" — see projects/titles',
        'plan.md#goal: TITLE_LABEL_CODE: remove "G2:" — see projects/titles',
        'briefs/01-work.md: TITLE_LABEL_CODE: remove "Wave 3" — see projects/titles',
        expect.stringContaining('briefs/20-work.md: DESCRIPTION_FILE_POINTER'),
      ])
      expect(list).not.toHaveBeenCalled()
      expect(create).not.toHaveBeenCalled()
      expect(fs.existsSync(path.join(tempDir, 'manifest.json'))).toBe(false)
    })

    it('reports progress and safe retry guidance when the first import group times out', async () => {
      vi.useFakeTimers()
      fs.writeFileSync(path.join(tempDir, 'plan.md'), '# Plan\n')
      const create = vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 65_000))
        return { data: null, error: { code: 'network/timeout', message: 'Import timed out' } }
      })
      const api = {
        organizationId: 'org_1',
        projects: { delivery: { planImports: { create } } },
      } as unknown as DelegationApi
      const print = vi.fn()
      const result = plansImportCommand([tempDir, '--project', 'prj_1'], { cwd: tempDir, api, print })
      await vi.advanceTimersByTimeAsync(10_000)
      expect(print).toHaveBeenCalledWith(`Importing ${path.basename(tempDir)}: waiting for group 1 of 1 to finish…`)
      await vi.advanceTimersByTimeAsync(55_000)
      expect(await result).toBe(1)
      expect(create).toHaveBeenCalledTimes(1)
      expect(print).toHaveBeenCalledWith('network/timeout')
      expect(print).toHaveBeenCalledWith('The server may still be importing this group. Wait for it to finish before retrying. Imported records are matched by source reference.')
      expect(print).toHaveBeenCalledWith('Check whether the first import created an Issue. If it did, use its key with --issue when retrying to avoid creating a duplicate.')
      expect(print).toHaveBeenCalledWith('You can safely rerun the import with the same folder and Issue.')
      expect(fs.existsSync(path.join(tempDir, 'manifest.json'))).toBe(false)
      const prints = print.mock.calls.length
      await vi.advanceTimersByTimeAsync(10_000)
      expect(print).toHaveBeenCalledTimes(prints)
    })

    it('with mocked SDK: prints exact summary line and conflict/staged lines, writes manifest with ids, and returns 0 / 3 / 1', async () => {
      // Create test planning folder
      fs.writeFileSync(path.join(tempDir, 'plan.md'), '# Intent\n', 'utf8')
      fs.mkdirSync(path.join(tempDir, 'briefs'), { recursive: true })
      fs.writeFileSync(
        path.join(tempDir, 'briefs', '01-work.md'),
        '# Brief 1\n',
        'utf8'
      )

      const mockCreate = vi.fn().mockResolvedValue({
        data: {
          planId: 'pln_10',
          runId: 'run_20',
          issueId: 'iss_30',
          items: [
            { path: 'plan.md', kind: 'plan', action: 'created', id: 'pln_10' },
            {
              path: 'briefs/01-work.md',
              kind: 'brief',
              action: 'created',
              id: 'brf_40',
            },
          ],
          problems: [],
          documents: emptyDocuments,
          skippedTools: 0,
        },
        error: null,
      })

      const fakeApi = {
        organizationId: 'org_1',
        projects: {
          projects: {
            list: vi.fn().mockResolvedValue({
              data: { data: [{ id: 'prj_1', key: 'TEST' }], has_more: false },
              error: null,
            }),
          },
          delivery: {
            planImports: {
              create: mockCreate,
            },
          },
        },
      } as unknown as DelegationApi

      const printed: string[] = []
      const deps = {
        cwd: tempDir,
        api: fakeApi,
        print: (line: string) => printed.push(line),
      }

      // Exit code 0 on clean import
      const code = await plansImportCommand(
        [tempDir, '--project', 'TEST'],
        deps
      )
      expect(code).toBe(0)
      expect(printed).toEqual([
        `Imported ${path.basename(tempDir)}: 2 created, 0 updated, 0 unchanged, 0 staged, 0 conflicts.`,
        'Documents: 0 new, 0 updated, 0 unchanged.',
        'Skipped: 0 files under tools/.',
      ])

      // Manifest verified
      const manifestPath = path.join(tempDir, 'manifest.json')
      expect(fs.existsSync(manifestPath)).toBe(true)
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
      expect(manifest.schemaVersion).toBe(1)
      expect(manifest.project).toBe('TEST')
      expect(manifest.planId).toBe('pln_10')
      expect(manifest.runId).toBe('run_20')
      expect(manifest.issueId).toBe('iss_30')
      expect(manifest.files).toEqual({
        'plan.md': { kind: 'plan', id: 'pln_10', action: 'created' },
        'briefs/01-work.md': { kind: 'brief', id: 'brf_40', action: 'created' },
      })

      // Test exit code 3 with conflicts and staged items
      printed.length = 0
      mockCreate.mockResolvedValueOnce({
        data: {
          planId: 'pln_10',
          runId: 'run_20',
          issueId: 'iss_30',
          items: [
            {
              path: 'plan.md',
              kind: 'plan',
              action: 'unchanged',
              id: 'pln_10',
            },
            {
              path: 'briefs/01-work.md',
              kind: 'brief',
              action: 'conflict',
              id: 'brf_40',
              reason: 'The Brief has run; create a new Brief instead.',
            },
            {
              path: 'reports/01-work-report.md',
              kind: 'report',
              action: 'staged',
              id: null,
              reason: 'No worker front matter; staged for manual review.',
            },
          ],
          problems: [],
          documents: emptyDocuments,
          skippedTools: 0,
        },
        error: null,
      })

      const conflictCode = await plansImportCommand(
        [tempDir, '--project', 'TEST'],
        deps
      )
      expect(conflictCode).toBe(3)
      expect(printed).toEqual([
        `Imported ${path.basename(tempDir)}: 0 created, 0 updated, 1 unchanged, 1 staged, 1 conflicts.`,
        'Documents: 0 new, 0 updated, 0 unchanged.',
        'Skipped: 0 files under tools/.',
        'conflict: briefs/01-work.md: The Brief has run; create a new Brief instead.',
        'staged: reports/01-work-report.md: No worker front matter; staged for manual review.',
      ])

      // Test --dry-run writes no manifest
      fs.rmSync(manifestPath, { force: true })
      printed.length = 0
      mockCreate.mockResolvedValueOnce({
        data: {
          planId: 'pln_10',
          runId: 'run_20',
          issueId: 'iss_30',
          items: [
            { path: 'plan.md', kind: 'plan', action: 'created', id: 'pln_10' },
          ],
          problems: [],
          documents: emptyDocuments,
          skippedTools: 0,
        },
        error: null,
      })

      const dryRunCode = await plansImportCommand(
        [tempDir, '--project', 'TEST', '--dry-run'],
        deps
      )
      expect(dryRunCode).toBe(0)
      expect(mockCreate.mock.lastCall?.[2]).toMatchObject({ dryRun: true })
      expect(printed[0]).toBe(
        `Dry run for ${path.basename(tempDir)}: would create 1, update 0, leave 0 unchanged, and stage 0; 0 conflicts. No changes were applied.`
      )
      expect(fs.existsSync(manifestPath)).toBe(false)

      // Test error code 1 on API failure
      printed.length = 0
      mockCreate.mockResolvedValueOnce({
        data: null,
        error: {
          code: 'projects/plan-import-invalid',
          message: 'Something went wrong',
          details: { file: 'plan.md', field: 'body', maximum: 100000 },
        },
      })
      const errorCode = await plansImportCommand(
        [tempDir, '--project', 'TEST'],
        deps
      )
      expect(errorCode).toBe(1)
      expect(printed).toEqual([
        `Could not import ${path.basename(tempDir)}: Something went wrong`,
        'projects/plan-import-invalid',
        JSON.stringify({ file: 'plan.md', field: 'body', maximum: 100000 }),
      ])
      expect(fs.existsSync(manifestPath)).toBe(false)
    })

    it.each(['PROJ', 'proj', 'prj_resolved'])(
      'resolves --project %s before importing',
      async (project) => {
        fs.writeFileSync(path.join(tempDir, 'plan.md'), '# Plan\n')
        const list = vi
          .fn()
          .mockResolvedValueOnce({
            data: { data: [{ id: 'prj_other', key: 'OTHER' }], has_more: true },
            error: null,
          })
          .mockResolvedValueOnce({
            data: {
              data: [{ id: 'prj_resolved', key: 'PROJ' }],
              has_more: false,
            },
            error: null,
          })
        const create = vi.fn().mockResolvedValue({
          data: {
            planId: 'pln_test',
            runId: 'run_test',
            issueId: 'iss_test',
            items: [],
            problems: [],
            documents: emptyDocuments,
            skippedTools: 0,
          },
          error: null,
        })
        const api = {
          organizationId: 'org_1',
          projects: {
            projects: { list },
            delivery: { planImports: { create } },
          },
        } as unknown as DelegationApi
        expect(
          await plansImportCommand(
            [tempDir, '--project', project, '--dry-run'],
            { cwd: tempDir, api, print: vi.fn() }
          )
        ).toBe(0)
        expect(create).toHaveBeenCalledWith(
          'org_1',
          'prj_resolved',
          expect.any(Object)
        )
        if (project.startsWith('prj_')) {
          expect(list).not.toHaveBeenCalled()
        } else {
          expect(list.mock.calls).toEqual([
            ['org_1', { limit: 100, includeArchived: true }],
            [
              'org_1',
              { limit: 100, includeArchived: true, startingAfter: 'prj_other' },
            ],
          ])
        }
        expect(fs.existsSync(path.join(tempDir, 'manifest.json'))).toBe(false)
      }
    )

    it.each(['missing', 'error'])(
      'does not import when project-key lookup returns %s',
      async (outcome) => {
        fs.writeFileSync(path.join(tempDir, 'plan.md'), '# Plan\n')
        const list = vi.fn().mockResolvedValue(
          outcome === 'missing'
            ? { data: { data: [], has_more: false }, error: null }
            : {
                data: null,
                error: { code: 'projects/forbidden', message: 'Forbidden' },
              }
        )
        const create = vi.fn()
        const api = {
          organizationId: 'org_1',
          projects: {
            projects: { list },
            delivery: { planImports: { create } },
          },
        } as unknown as DelegationApi
        expect(
          await plansImportCommand([tempDir, '--project', 'PROJ'], {
            cwd: tempDir,
            api,
            print: vi.fn(),
          })
        ).toBe(1)
        expect(create).not.toHaveBeenCalled()
        expect(fs.existsSync(path.join(tempDir, 'manifest.json'))).toBe(false)
      }
    )
  })

  describe('3. eight76 plans export', () => {
    it('writes expected files with front matter and sections for a mocked Plan, two Briefs (one child) and one Decision', async () => {
      const exportDir = path.join(tempDir, 'exported-plan')
      const documents = [
        {
          id: 'doc_1',
          path: 'runbook.md',
          kind: 'runbook',
          body: '# Runbook\r\n\r\n  Keep spacing.\r\n',
        },
        {
          id: 'doc_2',
          path: 'research/notes.txt',
          kind: 'research',
          body: '\uFEFFcafé 🗒️\r\n\tEnd without newline',
        },
      ] satisfies StoredDocument[]
      const documentReads = mockDocumentReads(documents)

      const fakeApi = {
        organizationId: 'org_1',
        projects: {
          projects: {
            list: vi.fn().mockResolvedValue({
              data: { data: [{ id: 'prj_1', key: 'TEST' }], has_more: false },
              error: null,
            }),
          },
          plans: {
            documents: documentReads,
            retrieve: vi.fn().mockResolvedValue({
              data: {
                id: 'pln_1',
                title: 'Test Plan',
                page: { issueId: 'iss_1' },
                pinnedRuns: [{ id: 'run_1' }],
                associations: [],
              },
              error: null,
            }),
            export: vi.fn().mockResolvedValue({
              data: { body: '# Test Plan\n\nPlan markdown body.\n' },
              error: null,
            }),
          },
          delivery: {
            runs: {
              list: vi.fn().mockResolvedValue({
                data: {
                  data: [
                    {
                      id: 'run_1',
                      planId: 'pln_1',
                      issueId: 'iss_1',
                      number: 1,
                      createdAt: 1700000000,
                    },
                  ],
                },
                error: null,
              }),
            },
            briefs: {
              list: vi.fn().mockResolvedValue({
                data: {
                  data: [
                    {
                      id: 'brf_1',
                      key: '01-parent',
                      title: 'Parent Brief',
                      size: 'large',
                      parentBriefId: null,
                      parentSections: [],
                      bodyMarkdown:
                        '# 01-parent: Parent Brief\n\nParent content.\n',
                    },
                    {
                      id: 'brf_2',
                      key: '01a-child',
                      title: 'Child Brief',
                      size: 'small',
                      parentBriefId: 'brf_1',
                      parentSections: ['Parent content.'],
                      bodyMarkdown:
                        '# 01a-child: Child Brief\n\nChild content.\n',
                    },
                  ],
                },
                error: null,
              }),
              notes: {
                list: vi.fn().mockResolvedValue({
                  data: { data: [] },
                  error: null,
                }),
              },
            },
            planDecisions: {
              list: vi.fn().mockResolvedValue({
                data: {
                  data: [
                    {
                      id: 'dec_1',
                      number: 1,
                      title: 'Use SQLite For Local Storage',
                      status: 'accepted',
                      decidedAt: 1700000000,
                      bodyMarkdown:
                        'Need local storage.\n\nUse SQLite.\n\nFast and embeddable.',
                      alternatives: [
                        { option: 'Postgres', reason: 'Too heavy for CLI.' },
                      ],
                      consequencesMarkdown: 'Single local file.',
                    },
                  ],
                },
                error: null,
              }),
            },
          },
        },
      } as unknown as DelegationApi

      const printed: string[] = []
      const deps = {
        cwd: tempDir,
        api: fakeApi,
        print: (line: string) => printed.push(line),
      }

      const code = await plansExportCommand(
        ['pln_1', exportDir, '--project', 'TEST'],
        deps
      )
      expect(code).toBe(0)
      expect(documentReads.list).toHaveBeenCalledWith('org_1', 'pln_1')
      for (const document of documents) {
        expect(documentReads.get).toHaveBeenCalledWith(
          'org_1',
          'pln_1',
          document.path
        )
        expect(fs.readFileSync(path.join(exportDir, document.path))).toEqual(
          Buffer.from(document.body, 'utf8')
        )
      }

      // 1. plan.md
      const planMd = fs.readFileSync(path.join(exportDir, 'plan.md'), 'utf8')
      expect(planMd).toBe('# Test Plan\n\nPlan markdown body.\n')

      // 2. Parent brief
      const parentBriefMd = fs.readFileSync(
        path.join(exportDir, 'briefs', '01-parent.md'),
        'utf8'
      )
      expect(parentBriefMd).toContain('size: large')
      expect(parentBriefMd).not.toContain('\nparent:')
      expect(parentBriefMd).toContain('# 01-parent: Parent Brief')

      // 3. Child brief
      const childBriefMd = fs.readFileSync(
        path.join(exportDir, 'briefs', '01a-child.md'),
        'utf8'
      )
      expect(childBriefMd).toContain('size: small')
      expect(childBriefMd).toContain('parent: 01-parent')
      expect(childBriefMd).toContain('parentSections:')
      expect(childBriefMd).toContain('  - Parent content.')
      expect(childBriefMd).toContain('# 01a-child: Child Brief')

      // 4. Decision
      const decisionMd = fs.readFileSync(
        path.join(
          exportDir,
          'decisions',
          'D01-use-sqlite-for-local-storage.md'
        ),
        'utf8'
      )
      expect(decisionMd).toContain('id: D01')
      expect(decisionMd).toContain('status: accepted')
      expect(decisionMd).toContain('date: 2023-11-14')
      expect(decisionMd).toContain('# D01: Use SQLite For Local Storage')
      expect(decisionMd).toContain('## Status\n\naccepted')
      expect(decisionMd).toContain(
        '## Decision\n\nNeed local storage.\n\nUse SQLite.\n\nFast and embeddable.'
      )
      expect(decisionMd).toContain(
        '## Alternatives considered\n\n- Postgres: Too heavy for CLI.'
      )
      expect(decisionMd).toContain('## Consequences\n\nSingle local file.')

      // 5. manifest.json
      const manifest = JSON.parse(
        fs.readFileSync(path.join(exportDir, 'manifest.json'), 'utf8')
      )
      expect(manifest.schemaVersion).toBe(1)
      expect(manifest.project).toBe('TEST')
      expect(manifest.planId).toBe('pln_1')
      expect(manifest.runId).toBe('run_1')
      expect(manifest.issueId).toBe('iss_1')
      expect(manifest.files['plan.md']).toEqual({
        kind: 'plan',
        id: 'pln_1',
        action: 'unchanged',
      })
      for (const document of documents) {
        expect(manifest.files[document.path]).toEqual({
          kind: document.kind,
          id: document.id,
          action: 'unchanged',
        })
      }
      expect(manifest.files['briefs/01-parent.md']).toEqual({
        kind: 'brief',
        id: 'brf_1',
        action: 'unchanged',
      })
      expect(manifest.files['briefs/01a-child.md']).toEqual({
        kind: 'brief',
        id: 'brf_2',
        action: 'unchanged',
      })
      expect(
        manifest.files['decisions/D01-use-sqlite-for-local-storage.md']
      ).toEqual({
        kind: 'decision',
        id: 'dec_1',
        action: 'unchanged',
      })

      // Refuses to overwrite without --force (exit 3)
      fs.writeFileSync(path.join(exportDir, 'research/notes.txt'), 'Local edit')
      printed.length = 0
      const overwriteRefusedCode = await plansExportCommand(
        ['pln_1', exportDir, '--project', 'TEST'],
        deps
      )
      expect(overwriteRefusedCode).toBe(3)
      expect(printed).toContain('exists: plan.md')
      expect(printed).toContain('exists: briefs/01-parent.md')
      expect(printed).toContain('exists: briefs/01a-child.md')
      expect(printed).toContain(
        'exists: decisions/D01-use-sqlite-for-local-storage.md'
      )
      expect(printed).toContain('exists: manifest.json')
      expect(printed).toContain('exists: research/notes.txt')
      expect(
        fs.readFileSync(path.join(exportDir, 'research/notes.txt'), 'utf8')
      ).toBe('Local edit')

      // Overwrites with --force
      printed.length = 0
      const forceCode = await plansExportCommand(
        ['pln_1', exportDir, '--project', 'TEST', '--force'],
        deps
      )
      expect(forceCode).toBe(0)
      for (const document of documents) {
        expect(fs.readFileSync(path.join(exportDir, document.path))).toEqual(
          Buffer.from(document.body, 'utf8')
        )
      }
    })

    it('exports phase-only Briefs, Briefs across multiple Runs, scopePaths, forbiddenPaths, and dependsOn cleanly back through parsePlanningFolder (S1)', async () => {
      const exportDir = path.join(tempDir, 'exported-s1')
      const documentReads = mockDocumentReads([])
      const fakeApi = {
        organizationId: 'org_1',
        projects: {
          projects: {
            list: vi.fn().mockResolvedValue({
              data: { data: [{ id: 'prj_1', key: 'TEST' }], has_more: false },
              error: null,
            }),
          },
          plans: {
            documents: documentReads,
            retrieve: vi.fn().mockResolvedValue({
              data: {
                id: 'pln_1',
                title: 'Multi-run Plan',
                page: { issueId: 'iss_1' },
                pinnedRuns: [{ id: 'run_1' }, { id: 'run_2' }],
                associations: [],
              },
              error: null,
            }),
            export: vi.fn().mockResolvedValue({
              data: { body: '# Multi-run Plan\n\nBody.\n' },
              error: null,
            }),
            phases: {
              list: vi.fn().mockResolvedValue({
                data: {
                  data: [
                    { id: 'pphase_1', number: 1, title: 'Phase 1' },
                    { id: 'pphase_2', number: 2, title: 'Phase 2' },
                  ],
                },
                error: null,
              }),
            },
          },
          delivery: {
            runs: {
              list: vi.fn().mockResolvedValue({
                data: {
                  data: [
                    {
                      id: 'run_1',
                      planId: 'pln_1',
                      issueId: 'iss_1',
                      number: 1,
                      createdAt: 1700000000,
                    },
                    {
                      id: 'run_2',
                      planId: 'pln_1',
                      issueId: 'iss_1',
                      number: 2,
                      createdAt: 1700000100,
                    },
                  ],
                },
                error: null,
              }),
            },
            phases: {
              briefs: vi.fn().mockImplementation(async (_org: string, phaseId: string) => ({
                data: {
                  data:
                    phaseId === 'pphase_1'
                      ? [
                          {
                            id: 'brf_phase_only',
                            key: '01-phase-only',
                            title: 'Phase Only Brief',
                            size: 'large',
                            runId: null,
                            phaseId: 'pphase_1',
                            parentBriefId: null,
                            parentSections: [],
                            scopePaths: ['apps/api/src/**/*.ts', 'sdk/src/types.ts'],
                            forbiddenPaths: ['scripts/**', '.github/**'],
                            bodyMarkdown:
                              '# 01-phase-only: Phase Only Brief\n\nPhase-only body.\n',
                          },
                        ]
                      : [
                          {
                            id: 'brf_run2',
                            key: '02-run-two',
                            title: 'Run 2 Brief',
                            size: 'large',
                            runId: 'run_2',
                            phaseId: 'pphase_2',
                            parentBriefId: null,
                            parentSections: [],
                            scopePaths: ['cli/src/plans.ts'],
                            forbiddenPaths: ['package.json'],
                            bodyMarkdown:
                              '# 02-run-two: Run 2 Brief\n\nRun 2 body.\n',
                          },
                        ],
                },
                error: null,
              })),
            },
            briefs: {
              list: vi.fn().mockImplementation(async (_org: string, runId: string) => ({
                data: {
                  data:
                    runId === 'run_1'
                      ? [
                          {
                            id: 'brf_run1_only',
                            key: '03-run-one',
                            title: 'Run 1 Only Brief',
                            size: 'small',
                            runId: 'run_1',
                            phaseId: null,
                            parentBriefId: null,
                            parentSections: [],
                            scopePaths: ['src/features/glossary/*.tsx'],
                            forbiddenPaths: [],
                            bodyMarkdown:
                              '# 03-run-one: Run 1 Only Brief\n\nRun 1 body.\n',
                          },
                        ]
                      : [],
                },
                error: null,
              })),
              notes: {
                list: vi.fn().mockResolvedValue({
                  data: { data: [] },
                  error: null,
                }),
              },
            },
            dependencies: {
              list: vi.fn().mockImplementation(async (_org: string, runId: string) => ({
                data: {
                  data:
                    runId === 'run_2'
                      ? [
                          {
                            id: 'dep_1',
                            fromType: 'brief',
                            fromId: 'brf_run2',
                            toType: 'brief',
                            toId: 'brf_phase_only',
                            kind: 'depends_on',
                          },
                        ]
                      : [],
                },
                error: null,
              })),
            },
            planDecisions: {
              list: vi.fn().mockResolvedValue({
                data: { data: [] },
                error: null,
              }),
            },
          },
        },
      } as unknown as DelegationApi

      const code = await plansExportCommand(
        ['pln_1', exportDir, '--project', 'TEST'],
        { cwd: tempDir, api: fakeApi, print: vi.fn() }
      )
      expect(code).toBe(0)

      const files = readFolder(exportDir)
      const parsed = parsePlanningFolder(files)
      expect(parsed.problems).toEqual([])
      const byKey = new Map(parsed.briefs.map((b) => [b.key, b]))
      expect([...byKey.keys()].sort()).toEqual([
        '01-phase-only',
        '02-run-two',
        '03-run-one',
      ])
      expect(byKey.get('01-phase-only')).toMatchObject({
        scopePaths: ['apps/api/src/**/*.ts', 'sdk/src/types.ts'],
        forbiddenPaths: ['scripts/**', '.github/**'],
      })
      expect(byKey.get('02-run-two')).toMatchObject({
        scopePaths: ['cli/src/plans.ts'],
        forbiddenPaths: ['package.json'],
        dependsOn: ['01-phase-only'],
      })
      expect(byKey.get('03-run-one')).toMatchObject({
        scopePaths: ['src/features/glossary/*.tsx'],
        forbiddenPaths: [],
      })
    })
  })

  describe('Document import and export', () => {
    function documentApi(documents: StoredDocument[] = []) {
      const reads = mockDocumentReads(documents)
      const create = vi.fn().mockResolvedValue({
        data: {
          planId: 'pln_1',
          runId: null,
          issueId: null,
          items: [
            { path: 'plan.md', kind: 'plan', id: 'pln_1', action: 'created' },
          ],
          problems: [],
          documents: { ...emptyDocuments, created: documents.length },
          skippedTools: 0,
        },
        error: null,
      })
      const api = {
        organizationId: 'org_1',
        projects: {
          projects: {
            list: vi.fn().mockResolvedValue({
              data: { data: [{ id: 'prj_1', key: 'TEST' }], has_more: false },
              error: null,
            }),
          },
          plans: {
            documents: reads,
            retrieve: vi
              .fn()
              .mockResolvedValue({ data: { id: 'pln_1' }, error: null }),
            export: vi
              .fn()
              .mockResolvedValue({ data: { body: '# Plan\n' }, error: null }),
          },
          delivery: {
            planImports: { create },
            planDecisions: {
              list: vi
                .fn()
                .mockResolvedValue({ data: { data: [] }, error: null }),
            },
          },
        },
      } as unknown as DelegationApi
      return { api, reads, create }
    }

    it('imports text files, reads only the root manifest as metadata, and round trips every document byte', async () => {
      const source = path.join(tempDir, 'source')
      const destination = path.join(tempDir, 'destination')
      const contents: Record<string, string> = {
        'plan.md': '# Plan\n',
        'runbook.md': '# Runbook\r\n\r\n  Keep spacing.\r\n',
        'research/notes.txt': '\uFEFFcafé 🗒️\r\n\tNo final newline',
        'research/data.json': '{ "key": "value" }\n',
        'guidance/settings.yaml': 'enabled: true\n',
        'guidance/settings.yml': 'enabled: false\r\n',
        'references/results.csv': 'a,b\n1,2\n',
        'research/manifest.json': '{"importedAt":9999}\n',
        'package.json': '{}\n',
        'manifest.json': '{"importedAt":1234}\n',
        'references/diagram.png': 'binary',
        'tools/watch.sh': 'ignored',
        'research/oversized.txt': 'x'.repeat(512 * 1024 + 1),
      }
      for (const [filePath, body] of Object.entries(contents)) {
        fs.mkdirSync(path.dirname(path.join(source, filePath)), {
          recursive: true,
        })
        fs.writeFileSync(path.join(source, filePath), body)
      }
      const stored: StoredDocument[] = []
      const { api, reads, create } = documentApi(stored)
      create.mockImplementation(
        async (_org: string, _project: string, input: PlanImportInput) => {
          stored.push(
            ...parsePlanningFolder(input.files).documents.map(
              (document, index) => ({
                id: `doc_${index}`,
                path: document.path,
                kind: document.kind,
                body: document.content,
              })
            )
          )
          return {
            data: {
              planId: 'pln_1',
              runId: null,
              issueId: null,
              items: [
                {
                  path: 'plan.md',
                  kind: 'plan',
                  id: 'pln_1',
                  action: 'created',
                },
              ],
              problems: [],
              documents: { ...emptyDocuments, created: stored.length },
              skippedTools: 0,
            },
            error: null,
          }
        }
      )
      const printed: string[] = []
      const deps = {
        cwd: tempDir,
        api,
        print: (line: string) => printed.push(line),
      }
      expect(
        await plansImportCommand([source, '--project', 'TEST'], deps)
      ).toBe(0)
      const input = create.mock.calls[0]![2] as PlanImportInput
      expect(input.lastImportedAt).toBe(1234)
      const expectedPaths = [
        'guidance/settings.yaml',
        'guidance/settings.yml',
        'package.json',
        'plan.md',
        'references/results.csv',
        'research/data.json',
        'research/manifest.json',
        'research/notes.txt',
        'runbook.md',
      ]
      expect(input.files.map((file) => file.path)).toEqual(expectedPaths)
      expect(printed).toEqual([
        'Imported source: 1 created, 0 updated, 0 unchanged, 0 staged, 0 conflicts.',
        'Documents: 8 new, 0 updated, 0 unchanged.',
        'Skipped: 0 files under tools/.',
        'Not sent: research/oversized.txt. Larger than 512 KB.',
      ])
      expect(reads.list).toHaveBeenCalledWith('org_1', 'pln_1')
      expect(reads.get).not.toHaveBeenCalled()
      const manifest = JSON.parse(
        fs.readFileSync(path.join(source, 'manifest.json'), 'utf8')
      )
      expect(Object.keys(manifest.files).sort()).toEqual(expectedPaths)
      for (const document of stored) {
        expect(manifest.files[document.path]).toEqual({
          kind: document.kind,
          id: document.id,
          action: 'unchanged',
        })
      }

      expect(
        await plansExportCommand(
          ['pln_1', destination, '--project', 'TEST'],
          deps
        )
      ).toBe(0)
      for (const document of stored) {
        expect(fs.readFileSync(path.join(destination, document.path))).toEqual(
          fs.readFileSync(path.join(source, document.path))
        )
      }
      expect(reads.get).toHaveBeenCalledTimes(8)
      expect(readFolder(destination).map((file) => file.path)).toEqual(
        [...expectedPaths, 'manifest.json'].sort((a, b) => a.localeCompare(b))
      )
    })

    it('forwards document counts and notUploaded lines, and maps only documents stored by this import', async () => {
      const documents = [
        {
          id: 'doc_1',
          path: 'runbook.md',
          kind: 'runbook',
          body: '# Runbook\n',
        },
        {
          id: 'doc_2',
          path: 'research/notes.txt',
          kind: 'research',
          body: 'Old content',
        },
        {
          id: 'doc_3',
          path: 'research/old.txt',
          kind: 'research',
          body: 'Unrelated content',
        },
      ] satisfies StoredDocument[]
      fs.writeFileSync(path.join(tempDir, 'runbook.md'), '# Runbook\n')
      fs.mkdirSync(path.join(tempDir, 'research'))
      fs.writeFileSync(path.join(tempDir, 'research/notes.txt'), 'Not uploaded')
      const { api, create, reads } = documentApi(documents)
      create.mockResolvedValue({
        data: {
          planId: 'pln_1',
          runId: null,
          issueId: null,
          items: [],
          problems: [],
          documents: {
            created: 1,
            updated: 2,
            unchanged: 3,
            notUploaded: [
              {
                path: 'research/notes.txt',
                reason: 'More than 200 documents.',
              },
            ],
          },
          skippedTools: 7,
        },
        error: null,
      })
      const printed: string[] = []
      const deps = {
        cwd: tempDir,
        api,
        print: (line: string) => printed.push(line),
      }
      expect(
        await plansImportCommand([tempDir, '--project', 'TEST'], deps)
      ).toBe(0)
      expect(printed).toEqual([
        `Imported ${path.basename(tempDir)}: 0 created, 0 updated, 0 unchanged, 0 staged, 0 conflicts.`,
        'Documents: 1 new, 2 updated, 3 unchanged.',
        'Skipped: 7 files under tools/.',
        'Not uploaded: research/notes.txt. More than 200 documents.',
      ])
      const manifestPath = path.join(tempDir, 'manifest.json')
      expect(JSON.parse(fs.readFileSync(manifestPath, 'utf8')).files).toEqual({
        'runbook.md': { kind: 'runbook', id: 'doc_1', action: 'unchanged' },
      })
      const previousManifest = fs.readFileSync(manifestPath)
      reads.list.mockClear()
      expect(
        await plansImportCommand(
          [tempDir, '--project', 'TEST', '--dry-run'],
          deps
        )
      ).toBe(0)
      expect(reads.list).not.toHaveBeenCalled()
      expect(fs.readFileSync(manifestPath)).toEqual(previousManifest)

      reads.list.mockResolvedValueOnce({
        data: null,
        error: { message: 'no access' },
      })
      expect(
        await plansImportCommand([tempDir, '--project', 'TEST'], deps)
      ).toBe(1)
      expect(printed.at(-1)).toBe('no access')
      expect(fs.readFileSync(manifestPath)).toEqual(previousManifest)
    })

    it.each(['list', 'get'] as const)(
      'does not write a partial export when document %s fails',
      async (operation) => {
        const { api, reads } = documentApi([
          {
            id: 'doc_1',
            path: 'runbook.md',
            kind: 'runbook',
            body: '# Runbook\n',
          },
        ])
        reads[operation].mockResolvedValueOnce({
          data: null,
          error: { message: 'no access' },
        })
        const destination = path.join(tempDir, 'out')
        const printed: string[] = []
        expect(
          await plansExportCommand(
            ['pln_1', destination, '--project', 'TEST'],
            {
              cwd: tempDir,
              api,
              print: (line) => printed.push(line),
            }
          )
        ).toBe(1)
        expect(printed).toEqual(['no access'])
        expect(fs.existsSync(destination)).toBe(false)
      }
    )

    it.each([
      '../outside.txt',
      '/outside.txt',
      'C:\\outside.txt',
      'research/../../outside.txt',
      'plan.md',
      'manifest.json',
    ])(
      'refuses document path %s before writing any export files',
      async (documentPath) => {
        const { api, reads } = documentApi([
          { id: 'doc_1', path: documentPath, kind: 'other', body: 'Unsafe' },
        ])
        const destination = path.join(tempDir, 'out')
        expect(
          await plansExportCommand(
            ['pln_1', destination, '--project', 'TEST', '--force'],
            {
              cwd: tempDir,
              api,
              print: () => {},
            }
          )
        ).toBe(1)
        expect(reads.get).not.toHaveBeenCalled()
        expect(fs.existsSync(destination)).toBe(false)
      }
    )

    it('ignores stored documents under tools directories during export', async () => {
      const { api, reads } = documentApi([
        { id: 'doc_1', path: 'tools/watch.md', kind: 'other', body: 'Ignored' },
        {
          id: 'doc_2',
          path: 'research/tools/watch.txt',
          kind: 'research',
          body: 'Ignored',
        },
      ])
      const destination = path.join(tempDir, 'out')
      expect(
        await plansExportCommand(['pln_1', destination, '--project', 'TEST'], {
          cwd: tempDir,
          api,
          print: () => {},
        })
      ).toBe(0)
      expect(reads.get).not.toHaveBeenCalled()
      expect(readFolder(destination).map((file) => file.path)).toEqual([
        'manifest.json',
        'plan.md',
      ])
    })
  })

  describe('plans bulk pull', () => {
    it('lists paginated plans, exports open source folders without overwriting, and resolves a unique slug', async () => {
      const open = { id: 'pln_open', sourceFolder: 'original-work', slug: 'changed-title', title: 'Changed title', status: 'active' }
      const draft = { id: 'pln_draft', sourceFolder: null, slug: 'draft-work', title: 'Draft work', status: 'draft' }
      const completed = { id: 'pln_closed', slug: 'done', title: 'Done', status: 'completed' }
      const list = vi.fn()
        .mockResolvedValueOnce({ data: { data: [open], has_more: true }, error: null })
        .mockResolvedValue({ data: { data: [draft, completed], has_more: false }, error: null })
      const retrieve = vi.fn(async (_org, _project, ref) => ref === open.id
        ? { data: { ...open, page: {}, associations: [], pinnedRuns: [{ id: 'run_1' }] }, error: null }
        : { data: null, error: { code: 'projects/plan-not-found', message: 'not found' } })
      const api = { organizationId: 'org_1', projects: {
        plans: { list, retrieve, documents: mockDocumentReads([]),
          export: vi.fn().mockResolvedValue({ data: { body: '# Changed title\n' }, error: null }) },
        delivery: {
          briefs: { list: vi.fn().mockResolvedValue({ data: { data: [] }, error: null }) },
          reports: {
            listByRun: vi.fn().mockResolvedValue({ data: { data: [{ id: 'report_1' }], has_more: false }, error: null }),
            retrieve: vi.fn().mockResolvedValue({ data: { title: 'Checked plan', status: 'final', bodyMarkdown: 'Delivery evidence.' }, error: null }),
          },
          planDecisions: { list: vi.fn().mockResolvedValue({ data: { data: [
          { id: 'dec_1', title: 'Keep the first rule', status: 'accepted', number: 12, sourceRef: 'decision:prj_1:original-work/D01' },
        ] }, error: null }) } },
      } } as unknown as DelegationApi
      const print = vi.fn()
      const root = path.join(tempDir, 'plans')
      const local = path.join(root, 'draft-work')
      fs.mkdirSync(local, { recursive: true })
      fs.writeFileSync(path.join(local, 'plan.md'), '# My edits\n')
      const deps = { cwd: tempDir, api, print }
      expect(await plansCollectionCommand('pull', ['--project', 'prj_1'], deps)).toBe(0)
      expect(list).toHaveBeenNthCalledWith(2, 'org_1', 'prj_1', { limit: 100, starting_after: open.id })
      expect(fs.readFileSync(path.join(local, 'plan.md'), 'utf8')).toBe('# My edits\n')
      expect(fs.existsSync(path.join(root, 'done'))).toBe(false)
      const exported = readFolder(path.join(root, 'original-work'))
      expect(exported.map((file) => file.path)).toContain('decisions/D01-keep-the-first-rule.md')
      expect(exported.some((file) => file.path.startsWith('reports/'))).toBe(false)
      expect(fs.readFileSync(path.join(root, 'original-work/reports/.snapshots/report_1-report.md'), 'utf8')).toContain('Delivery evidence.')
      expect(parsePlanningFolder(exported).decisions[0]).toMatchObject({ recordId: 'dec_1', sourceNumber: 12 })
      expect(print).toHaveBeenCalledWith('Plans: 1 written, 1 skipped, 0 in conflict, 0 failed.')
      list.mockResolvedValue({ data: { data: [open, draft, completed], has_more: false }, error: null })
      expect(await plansCollectionCommand('list', ['--project', 'prj_1'], deps)).toBe(0)
      expect(print).toHaveBeenCalledWith('pln_closed	done	Done	completed')
      expect(await plansExportCommand(['original-work', 'elsewhere', '--project', 'prj_1'], deps)).toBe(0)
      expect(retrieve).toHaveBeenLastCalledWith('org_1', 'prj_1', 'pln_open')
      const escape = path.join(tempDir, 'escape')
      fs.symlinkSync(local, escape, 'dir')
      expect(await plansExportCommand([open.id, escape + path.sep, '--project', 'prj_1', '--force'], deps)).toBe(3)
      expect(fs.readFileSync(path.join(local, 'plan.md'), 'utf8')).toBe('# My edits\n')
    })

    it('re-imports a renamed export under its original folder identity', async () => {
      fs.writeFileSync(path.join(tempDir, 'plan.md'), '# Existing plan\n')
      fs.writeFileSync(path.join(tempDir, 'manifest.json'), JSON.stringify({
        planId: 'pln_open', projectId: 'prj_1', sourceFolder: 'original-work', issue: 'PROJ-1',
      }))
      const create = vi.fn().mockResolvedValue({ data: {
        planId: 'pln_open', runId: null, issueId: 'iss_1',
        items: [{ path: 'plan.md', kind: 'plan', action: 'unchanged', id: 'pln_open' }],
        problems: [], documents: emptyDocuments, overview: null,
      }, error: null })
      const api = { organizationId: 'org_1', projects: { delivery: { planImports: { create } } } } as unknown as DelegationApi
      const deps = { cwd: tempDir, api, print: vi.fn() }
      for (const _attempt of [1, 2]) {
        expect(await plansImportCommand(['.', '--project', 'prj_1'], deps)).toBe(0)
        expect(create).toHaveBeenLastCalledWith('org_1', 'prj_1', expect.objectContaining({
          folder: 'original-work', issue: 'PROJ-1',
        }))
      }
      expect(create).toHaveBeenCalledTimes(2)
    })
  })

  describe('4. CLI dispatch and help lines', () => {
    it('dispatches to plans import and plans export and shows help lines in usage', async () => {
      const printed: string[] = []
      const fakeEnv: HostEnvironment = {
        homeDir: tempDir,
        platform: 'linux',
      } as unknown as HostEnvironment
      const out = { log: (line: string) => printed.push(line) }

      // Help check
      const usageCode = await runCli(['plans'], fakeEnv, out)
      expect(usageCode).toBe(2)
      const usageText = printed.join('\n')
      expect(usageText).toContain(
        'plans import <folder> --project <id|key> [--issue <key>] [--dry-run]   Import a planning folder into 876'
      )
      expect(usageText).toContain(
        'plans export <planId> <folder> --project <id|key> [--force]   Write a Plan to a planning folder'
      )

      // Dispatch to import with missing args
      printed.length = 0
      const importMissingCode = await runCli(['plans', 'import'], fakeEnv, out)
      expect(importMissingCode).toBe(1)
      expect(printed[0]).toContain('Usage: eight76 plans import')

      // Dispatch to export with missing args
      printed.length = 0
      const exportMissingCode = await runCli(['plans', 'export'], fakeEnv, out)
      expect(exportMissingCode).toBe(1)
      expect(printed[0]).toContain('Usage: eight76 plans export')
    })
  })

  describe('5. Helper functions', () => {
    it('toKebabTitle formats lowercase, non-alphanumerics to hyphen, trimmed, max 60 chars', () => {
      expect(toKebabTitle('Use Postgres for persistence')).toBe(
        'use-postgres-for-persistence'
      )
      expect(
        toKebabTitle('   ---Special Characters & Numbers 123!@#---  ')
      ).toBe('special-characters-numbers-123')
      const longTitle = 'a'.repeat(80)
      expect(toKebabTitle(longTitle).length).toBe(60)
    })
  })

  describe('4. review fixes', () => {
    const item = (action: string, extra: object = {}) => ({
      path: 'plan.md',
      kind: 'plan',
      action,
      id: 'pln_1',
      ...extra,
    })
    const importApi = (data: object) => {
      const create = vi.fn().mockResolvedValue({
        data: {
          planId: 'pln_1',
          runId: 'run_1',
          issueId: 'iss_1',
          documents: emptyDocuments,
          skippedTools: 0,
          ...data,
        },
        error: null,
      })
      return {
        create,
        api: {
          organizationId: 'org_1',
          projects: {
            projects: {
              list: vi.fn().mockResolvedValue({
                data: {
                  data: [{ id: 'prj_1', key: 'TEST' }],
                  has_more: false,
                },
                error: null,
              }),
            },
            delivery: { planImports: { create } },
          },
        } as unknown as DelegationApi,
      }
    }

    it('keeps the previous importedAt when the import had conflicts, and prints parser problems', async () => {
      fs.writeFileSync(path.join(tempDir, 'plan.md'), '# Intent\n', 'utf8')
      fs.writeFileSync(
        path.join(tempDir, 'manifest.json'),
        JSON.stringify({ importedAt: 1234 }),
        'utf8'
      )
      const { create, api } = importApi({
        items: [
          item('conflict', { reason: 'Edited in 876 since the last import.' }),
        ],
        problems: [
          {
            path: 'briefs/x.md',
            message: 'Child brief has no parent phase brief.',
          },
        ],
      })
      const printed: string[] = []
      const code = await plansImportCommand([tempDir, '--project', 'TEST'], {
        cwd: tempDir,
        api,
        print: (line) => printed.push(line),
      })
      expect(code).toBe(3)
      expect(create).toHaveBeenCalledWith(
        'org_1',
        'prj_1',
        expect.objectContaining({ lastImportedAt: 1234 })
      )
      expect(printed).toContain(
        'problem: briefs/x.md: Child brief has no parent phase brief.'
      )
      const manifest = JSON.parse(
        fs.readFileSync(path.join(tempDir, 'manifest.json'), 'utf8')
      )
      expect(manifest.importedAt).toBe(1234)
      expect(manifest.files['plan.md']).toEqual({
        kind: 'plan',
        id: 'pln_1',
        action: 'conflict',
      })
    })

    it('advances importedAt on a clean import', async () => {
      fs.writeFileSync(path.join(tempDir, 'plan.md'), '# Intent\n', 'utf8')
      fs.writeFileSync(
        path.join(tempDir, 'manifest.json'),
        JSON.stringify({ importedAt: 1234 }),
        'utf8'
      )
      const { api } = importApi({ items: [item('updated')], problems: [] })
      await plansImportCommand([tempDir, '--project', 'TEST'], {
        cwd: tempDir,
        api,
        print: () => {},
      })
      const manifest = JSON.parse(
        fs.readFileSync(path.join(tempDir, 'manifest.json'), 'utf8')
      )
      expect(manifest.importedAt).toBeGreaterThan(1234)
    })

    it('sends manifest bases and --prefer, stores the new base, writes 876 edits to plan.md and prints conflict diffs (PROJ-211)', async () => {
      fs.writeFileSync(path.join(tempDir, 'plan.md'), '# Intent\n\nOld.\n', 'utf8')
      const base = { title: 'Intent', body: '# Intent\n\nOld.' }
      fs.writeFileSync(
        path.join(tempDir, 'manifest.json'),
        JSON.stringify({
          importedAt: 1234,
          files: { 'plan.md': { kind: 'plan', id: 'pln_1', action: 'unchanged', base } },
        }),
        'utf8'
      )
      const remote = { title: 'Intent', body: '# Intent\n\nEdited in 876.' }
      const { create, api } = importApi({
        items: [item('unchanged')],
        problems: [],
        sync: { 'plan.md': { base: remote, repo: remote } },
      })
      const code = await plansImportCommand(
        [tempDir, '--project', 'TEST', '--prefer', '876'],
        { cwd: tempDir, api, print: () => {} }
      )
      expect(code).toBe(0)
      expect(create).toHaveBeenCalledWith('org_1', 'prj_1', expect.objectContaining({
        prefer: '876',
        files: [expect.objectContaining({ path: 'plan.md', base })],
      }))
      expect(fs.readFileSync(path.join(tempDir, 'plan.md'), 'utf8')).toBe(remote.body)
      const manifest = JSON.parse(fs.readFileSync(path.join(tempDir, 'manifest.json'), 'utf8'))
      expect(manifest.files['plan.md'].base).toEqual(remote)

      const conflicted = importApi({
        items: [item('conflict', { reason: 'Edited in 876 since the last import.' })],
        problems: [],
        sync: { 'plan.md': { diff: '--- repo/plan.md\n+++ 876/plan.md\n' } },
      })
      const printed: string[] = []
      expect(await plansImportCommand([tempDir, '--project', 'TEST'], {
        cwd: tempDir, api: conflicted.api, print: (line) => printed.push(line),
      })).toBe(3)
      expect(printed).toContain('--- repo/plan.md\n+++ 876/plan.md\n')
      expect(printed).toContain('Resolve content conflicts with --prefer repo or --prefer 876.')

      const rejected: string[] = []
      expect(await plansImportCommand([tempDir, '--project', 'TEST', '--prefer', 'both'], {
        cwd: tempDir, api, print: (line) => rejected.push(line),
      })).toBe(1)
      expect(rejected[0]).toContain('[--prefer repo|876]')
    })

    it('rejects a flag that takes the next flag as its value', async () => {
      fs.writeFileSync(path.join(tempDir, 'plan.md'), '# Intent\n', 'utf8')
      const { create, api } = importApi({ items: [], problems: [] })
      const printed: string[] = []
      const code = await plansImportCommand(
        [tempDir, '--project', '--dry-run'],
        { cwd: tempDir, api, print: (line) => printed.push(line) }
      )
      expect(code).toBe(1)
      expect(printed[0]).toMatch(/^Usage: eight76 plans import/)
      expect(create).not.toHaveBeenCalled()
    })

    it('collects every JSON file, including a nested manifest as document content', () => {
      fs.writeFileSync(path.join(tempDir, 'plan.md'), '# Plan\n', 'utf8')
      fs.writeFileSync(path.join(tempDir, 'package.json'), '{}', 'utf8')
      fs.writeFileSync(path.join(tempDir, 'manifest.json'), '{}', 'utf8')
      fs.mkdirSync(path.join(tempDir, 'sub'))
      fs.writeFileSync(path.join(tempDir, 'sub', 'manifest.json'), '{}', 'utf8')
      expect(readFolder(tempDir).map((f) => f.path)).toEqual([
        'manifest.json',
        'package.json',
        'plan.md',
        'sub/manifest.json',
      ])
    })

    it("exports only this Plan's Run, writes supersedes, and skips unsafe keys and unnumbered Decisions", async () => {
      const exportDir = path.join(tempDir, 'out')
      const briefsList = vi.fn().mockResolvedValue({
        data: {
          data: [
            { id: 'b1', key: '01-ok', title: 'Ok', bodyMarkdown: '# Ok\n' },
            { id: 'b2', key: '../evil', title: 'Evil', bodyMarkdown: 'x' },
          ],
        },
        error: null,
      })
      const api = {
        organizationId: 'org_1',
        projects: {
          projects: {
            list: vi.fn().mockResolvedValue({
              data: { data: [{ id: 'prj_1', key: 'TEST' }], has_more: false },
              error: null,
            }),
          },
          plans: {
            documents: mockDocumentReads(),
            retrieve: vi.fn().mockResolvedValue({
              data: {
                id: 'pln_1',
                page: { issueId: 'iss_1' },
                associations: [],
              },
              error: null,
            }),
            export: vi
              .fn()
              .mockResolvedValue({ data: { body: '# P\n' }, error: null }),
          },
          delivery: {
            runs: {
              list: vi.fn().mockResolvedValue({
                data: {
                  data: [
                    { id: 'run_other', planId: 'pln_other', createdAt: 9 },
                    { id: 'run_mine', planId: 'pln_1', createdAt: 1 },
                  ],
                },
                error: null,
              }),
            },
            briefs: {
              list: briefsList,
              notes: {
                list: vi.fn().mockResolvedValue({
                  data: { data: [] },
                  error: null,
                }),
              },
            },
            planDecisions: {
              list: vi.fn().mockResolvedValue({
                data: {
                  data: [
                    {
                      id: 'd1',
                      number: 1,
                      title: 'Old',
                      status: 'superseded',
                      supersededById: 'd2',
                      createdAt: 1700000000,
                    },
                    {
                      id: 'd2',
                      number: 2,
                      title: 'New',
                      status: 'accepted',
                      createdAt: 1700000000,
                    },
                    {
                      id: 'd3',
                      number: null,
                      title: 'No number',
                      status: 'accepted',
                    },
                  ],
                },
                error: null,
              }),
            },
          },
        },
      } as unknown as DelegationApi
      const printed: string[] = []
      const code = await plansExportCommand(
        ['pln_1', exportDir, '--project', 'TEST'],
        {
          cwd: tempDir,
          api,
          print: (line) => printed.push(line),
        }
      )
      expect(code).toBe(0)
      expect(briefsList).toHaveBeenCalledWith('org_1', 'run_mine')
      expect(fs.existsSync(path.join(exportDir, 'briefs', '01-ok.md'))).toBe(
        true
      )
      expect(fs.existsSync(path.join(tempDir, 'evil.md'))).toBe(false)
      expect(printed).toEqual([
        'skipped: brief b2: key ../evil is not a file name',
        'skipped: decision d3: it has no number',
      ])
      const newer = fs.readFileSync(
        path.join(exportDir, 'decisions', 'D02-new.md'),
        'utf8'
      )
      expect(newer).toContain('supersedes: 1')
      expect(
        fs.readFileSync(path.join(exportDir, 'decisions', 'D01-old.md'), 'utf8')
      ).not.toContain('supersedes:')
    })

    it('reports a failed run listing instead of exporting without Briefs', async () => {
      const api = {
        organizationId: 'org_1',
        projects: {
          projects: {
            list: vi.fn().mockResolvedValue({
              data: { data: [{ id: 'prj_1', key: 'TEST' }], has_more: false },
              error: null,
            }),
          },
          plans: {
            retrieve: vi.fn().mockResolvedValue({
              data: {
                id: 'pln_1',
                page: { issueId: 'iss_1' },
                associations: [],
              },
              error: null,
            }),
            export: vi
              .fn()
              .mockResolvedValue({ data: { body: '# P\n' }, error: null }),
          },
          delivery: {
            runs: {
              list: vi.fn().mockResolvedValue({
                data: null,
                error: { code: 'projects/forbidden', message: 'no access' },
              }),
            },
          },
        },
      } as unknown as DelegationApi
      const printed: string[] = []
      const code = await plansExportCommand(
        ['pln_1', path.join(tempDir, 'out'), '--project', 'TEST'],
        { cwd: tempDir, api, print: (line) => printed.push(line) }
      )
      expect(code).toBe(1)
      expect(printed[0]).toBe('Could not list runs for issue iss_1: no access')
      expect(fs.existsSync(path.join(tempDir, 'out'))).toBe(false)
    })

    it('formats briefs/NN-slug.notes.md telling readers to read the Brief first and round-trips through parsePlanningFolder', () => {
      const content = formatBriefNotesFile('05-one-brief', 'Phase 5', [
        {
          id: 'pnote_blocker_legacy',
          kind: 'blocker',
          briefRevision: 2,
          createdAt: 1732406400,
          bodyMarkdown: 'Waiting on review.',
        },
        {
          id: 'pnote_cont_legacy',
          kind: 'continuation',
          briefRevision: 1,
          createdAt: 1732320000,
          bodyMarkdown: 'Done: schema.',
        },
      ])
      expect(content).toContain('Read `05-one-brief.md` first.')
      const parsed = parsePlanningFolder([
        { path: 'briefs/05-one-brief.md', content: '# Phase 5' },
        { path: 'briefs/05-one-brief.notes.md', content },
      ])
      expect(parsed.problems).toEqual([])
      expect(parsed.notes).toHaveLength(2)
      expect(parsed.notes[0]).toMatchObject({
        briefKey: '05-one-brief',
        kind: 'continuation',
        briefRevision: 1,
        body: 'Done: schema.',
      })
      expect(parsed.notes[1]).toMatchObject({
        briefKey: '05-one-brief',
        kind: 'blocker',
        briefRevision: 2,
        body: 'Waiting on review.',
      })
    })
  })

  describe('4. --goal flag on eight76 plans import', () => {
    it('passes --goal to planImports.create and rejects missing value', async () => {
      fs.writeFileSync(path.join(tempDir, 'plan.md'), '# Goal Plan\n', 'utf8')
      const create = vi.fn().mockResolvedValue({
        data: {
          planId: 'pln_1',
          runId: 'run_1',
          issueId: 'iss_1',
          goalId: 'ms_1',
          items: [
            { path: 'plan.md', kind: 'plan', action: 'created', id: 'pln_1' },
          ],
          problems: [],
          documents: emptyDocuments,
          skippedTools: 0,
        },
        error: null,
      })
      const api = {
        organizationId: 'org_1',
        projects: {
          projects: {
            list: vi.fn().mockResolvedValue({
              data: { data: [{ id: 'prj_1', key: 'TEST' }], has_more: false },
              error: null,
            }),
          },
          delivery: { planImports: { create } },
        },
      } as unknown as DelegationApi
      const printed: string[] = []
      const deps = {
        cwd: tempDir,
        api,
        print: (line: string) => printed.push(line),
      }

      const missingVal = await plansImportCommand(
        [tempDir, '--project', 'TEST', '--goal'],
        deps
      )
      expect(missingVal).toBe(1)
      expect(printed[0]).toContain('--goal <key|name>')
      expect(create).not.toHaveBeenCalled()

      printed.length = 0
      const code = await plansImportCommand(
        [tempDir, '--project', 'TEST', '--goal', 'status-flows-up'],
        deps
      )
      expect(code).toBe(0)
      expect(create).toHaveBeenCalledWith(
        'org_1',
        'prj_1',
        expect.objectContaining({ goal: 'status-flows-up' })
      )
      const manifest = JSON.parse(
        fs.readFileSync(path.join(tempDir, 'manifest.json'), 'utf8')
      )
      expect(manifest.goalId).toBe('ms_1')
    })
  })

  describe('an unmatched --goal on eight76 plans import', () => {
    it('prints the value and the closest Goals from the server and exits 1', async () => {
      fs.writeFileSync(path.join(tempDir, 'plan.md'), '# Goal Plan\n', 'utf8')
      const message =
        'Goal "m2-launch" was not found in this Project. Closest Goals: m1-launch (First launch). To create a Goal, pass a plain-language name.'
      const create = vi.fn().mockResolvedValue({
        data: null,
        error: { code: 'projects/goal-not-found', message },
      })
      const api = {
        organizationId: 'org_1',
        projects: {
          projects: {
            list: vi.fn().mockResolvedValue({
              data: { data: [{ id: 'prj_1', key: 'TEST' }], has_more: false },
              error: null,
            }),
          },
          delivery: { planImports: { create } },
        },
      } as unknown as DelegationApi
      const printed: string[] = []

      // A key that reads like a label code: it names a Goal, so the local
      // writing check for new Goal names must leave it to the server.
      const code = await plansImportCommand(
        [tempDir, '--project', 'TEST', '--goal', 'm2-launch'],
        { cwd: tempDir, api, print: (line: string) => printed.push(line) }
      )

      expect(code).toBe(1)
      expect(printed.join('\n')).toContain(message)
      expect(fs.existsSync(path.join(tempDir, 'manifest.json'))).toBe(false)
    })
  })

  describe('4. eight76 plans reconcile', () => {
    it('defaults to dryRun, supports --plan/--goal/--apply, and prints changes and warnings', async () => {
      const run = vi
        .fn()
        .mockResolvedValueOnce({
          data: {
            object: 'projects.plan-reconcile',
            projectId: 'prj_1',
            dryRun: true,
            changes: [
              {
                record: 'run:imprun_1',
                from: 'proposed',
                to: 'completed',
                reason: 'Linked Issue PROJ-243 is completed.',
              },
            ],
            warnings: ['Suspected duplicate Issue PROJ-277'],
          },
          error: null,
        })
        .mockResolvedValueOnce({
          data: {
            object: 'projects.plan-reconcile',
            projectId: 'prj_1',
            dryRun: false,
            changes: [],
            warnings: [],
          },
          error: null,
        })

      const api = {
        organizationId: 'org_1',
        projects: {
          projects: {
            list: vi.fn().mockResolvedValue({
              data: { data: [{ id: 'prj_1', key: 'PROJ' }], has_more: false },
              error: null,
            }),
          },
          delivery: { planReconcile: { run } },
        },
      } as unknown as DelegationApi
      const printed: string[] = []
      const deps = {
        cwd: tempDir,
        api,
        print: (line: string) => printed.push(line),
      }

      const missingProject = await plansReconcileCommand([], deps)
      expect(missingProject).toBe(1)
      expect(printed[0]).toContain('Usage: eight76 plans reconcile')

      printed.length = 0
      const dryCode = await plansReconcileCommand(
        ['--project', 'PROJ', '--plan', 'wpg_1'],
        deps
      )
      expect(dryCode).toBe(0)
      expect(run).toHaveBeenCalledWith('org_1', 'prj_1', {
        plan: 'wpg_1',
        dryRun: true,
      })
      expect(printed).toEqual([
        'Dry run: 1 change(s), 1 warning(s).',
        '- run:imprun_1: proposed -> completed (Linked Issue PROJ-243 is completed.)',
        'Warning: Suspected duplicate Issue PROJ-277',
      ])

      printed.length = 0
      const applyCode = await plansReconcileCommand(
        ['--project', 'PROJ', '--goal', 'goal-1', '--apply'],
        deps
      )
      expect(applyCode).toBe(0)
      expect(run).toHaveBeenLastCalledWith('org_1', 'prj_1', {
        goal: 'goal-1',
        dryRun: false,
      })
      expect(printed).toEqual([
        'Applied 0 change(s), 0 warning(s).',
        'No changes needed.',
      ])
    })

    it('loops on nextCursor until null during --apply, printing per-batch progress and combined totals and deduplicated warnings', async () => {
      const run = vi
        .fn()
        .mockResolvedValueOnce({
          data: {
            object: 'projects.plan-reconcile',
            projectId: 'prj_1',
            dryRun: false,
            changes: [
              {
                record: 'run:imprun_1',
                from: 'proposed',
                to: 'completed',
                reason: 'Linked Issue PROJ-1 is completed.',
              },
            ],
            warnings: [
              'Run imprun_2 could not be completed: This run cannot be completed yet. (executions: agex_stale (status: running, last activity 2026-11-18T11:06:40.000Z))',
            ],
            nextCursor: 'imprun_2',
          },
          error: null,
        })
        .mockResolvedValueOnce({
          data: {
            object: 'projects.plan-reconcile',
            projectId: 'prj_1',
            dryRun: false,
            changes: [
              {
                record: 'run:imprun_3',
                from: 'implementing',
                to: 'completed',
                reason: 'Linked Issue PROJ-3 is completed.',
              },
              {
                record: 'goal:ms_1',
                from: 'open',
                to: 'completed',
                reason: 'All member Issues of Goal are terminal.',
              },
            ],
            warnings: [
              'Run imprun_2 could not be completed: This run cannot be completed yet. (executions: agex_stale (status: running, last activity 2026-11-18T11:06:40.000Z))',
              'Suspected duplicate Issue PROJ-277',
            ],
            nextCursor: null,
          },
          error: null,
        })

      const api = {
        organizationId: 'org_1',
        projects: {
          projects: {
            list: vi.fn().mockResolvedValue({
              data: { data: [{ id: 'prj_1', key: 'PROJ' }], has_more: false },
              error: null,
            }),
          },
          delivery: { planReconcile: { run } },
        },
      } as unknown as DelegationApi
      const printed: string[] = []

      const code = await plansReconcileCommand(
        ['--project', 'PROJ', '--limit', '2', '--apply'],
        { cwd: tempDir, api, print: (line) => printed.push(line) }
      )

      expect(code).toBe(0)
      expect(run).toHaveBeenCalledTimes(2)
      expect(run).toHaveBeenNthCalledWith(1, 'org_1', 'prj_1', {
        dryRun: false,
        limit: 2,
      })
      expect(run).toHaveBeenNthCalledWith(2, 'org_1', 'prj_1', {
        dryRun: false,
        limit: 2,
        cursor: 'imprun_2',
      })
      expect(printed).toEqual([
        'Batch 1: 1 change(s), 1 warning(s) (continuing)...',
        'Batch 2: 2 change(s), 2 warning(s).',
        'Applied 3 change(s), 2 warning(s).',
        '- run:imprun_1: proposed -> completed (Linked Issue PROJ-1 is completed.)',
        '- run:imprun_3: implementing -> completed (Linked Issue PROJ-3 is completed.)',
        '- goal:ms_1: open -> completed (All member Issues of Goal are terminal.)',
        'Warning: Run imprun_2 could not be completed: This run cannot be completed yet. (executions: agex_stale (status: running, last activity 2026-11-18T11:06:40.000Z))',
        'Warning: Suspected duplicate Issue PROJ-277',
      ])
    })

    it('reports partial progress with resume cursor on mid-loop error, guards repeated cursors, and validates --limit', async () => {
      const run = vi
        .fn()
        .mockResolvedValueOnce({
          data: {
            object: 'projects.plan-reconcile',
            projectId: 'prj_1',
            dryRun: false,
            changes: [
              {
                record: 'run:imprun_1',
                from: 'proposed',
                to: 'completed',
                reason: 'Done.',
              },
            ],
            warnings: [],
            nextCursor: 'imprun_1',
          },
          error: null,
        })
        .mockResolvedValueOnce({
          data: null,
          error: { code: 'projects/internal-error', message: 'Temporary error' },
        })

      const api = {
        organizationId: 'org_1',
        projects: {
          projects: {
            list: vi.fn().mockResolvedValue({
              data: { data: [{ id: 'prj_1', key: 'PROJ' }], has_more: false },
              error: null,
            }),
          },
          delivery: { planReconcile: { run } },
        },
      } as unknown as DelegationApi
      const printed: string[] = []
      const deps = {
        cwd: tempDir,
        api,
        print: (line: string) => printed.push(line),
      }

      const failCode = await plansReconcileCommand(
        ['--project', 'PROJ', '--apply'],
        deps
      )
      expect(failCode).toBe(1)
      expect(printed).toEqual([
        'Batch 1: 1 change(s), 0 warning(s) (continuing)...',
        'Could not reconcile plans for PROJ: Temporary error',
        'Completed 1 batch(es) (1 change(s), 0 warning(s)); resume cursor: imprun_1',
      ])

      // Repeated cursor guard stops infinite loop.
      printed.length = 0
      run.mockReset()
      run.mockResolvedValue({
        data: {
          object: 'projects.plan-reconcile',
          projectId: 'prj_1',
          dryRun: false,
          changes: [],
          warnings: [],
          nextCursor: 'imprun_stuck',
        },
        error: null,
      })
      const stuckCode = await plansReconcileCommand(
        ['--project', 'PROJ', '--apply'],
        deps
      )
      expect(stuckCode).toBe(1)
      expect(run).toHaveBeenCalledTimes(2)
      expect(printed.at(-1)).toBe(
        'Could not reconcile plans for PROJ: server returned repeated cursor "imprun_stuck".'
      )

      // Invalid --limit rejected without calling API.
      run.mockClear()
      for (const badLimit of ['0', '101', 'abc']) {
        printed.length = 0
        const badCode = await plansReconcileCommand(
          ['--project', 'PROJ', '--limit', badLimit, '--apply'],
          deps
        )
        expect(badCode).toBe(1)
        expect(printed[0]).toContain('Usage: eight76 plans reconcile')
      }
      expect(run).not.toHaveBeenCalled()
    })
  })

  describe('formatBriefNotesFile round-trip (Item 9)', () => {
    it('exports continuation notes with ## Ended headings, embedded tilde fences, ref ids, and resolved blockers cleanly back through parsePlanningFolder', () => {
      const exported = formatBriefNotesFile('05-one-brief', 'One Brief', [
        {
          id: 'pnote_blocker_1',
          kind: 'blocker',
          briefRevision: 2,
          resolvedAt: 1700000200,
          sourceRef: 'note:prj_1:plans/foo/briefs/05-one-brief.notes.md#abc123',
          createdAt: 1700000100,
          bodyMarkdown: 'Resolved blocker text.',
        },
        {
          id: 'pnote_cont_1',
          kind: 'continuation',
          briefRevision: 1,
          resolvedAt: null,
          sourceRef: null,
          createdAt: 1700000000,
          bodyMarkdown:
            '## Ended: failed\n\n### Done\n- Schema\n\n~~~~\ncode block\n~~~~',
        },
      ])

      const parsed = parsePlanningFolder([
        { path: 'briefs/05-one-brief.md', content: '# Phase 5: One Brief' },
        { path: 'briefs/05-one-brief.notes.md', content: exported },
      ])
      expect(parsed.problems).toEqual([])
      expect(parsed.notes).toHaveLength(2)
      expect(parsed.notes[0]).toMatchObject({
        kind: 'continuation',
        briefRevision: 1,
        ref: 'pnote_cont_1',
        resolved: false,
        body: '## Ended: failed\n\n### Done\n- Schema\n\n~~~~\ncode block\n~~~~',
      })
      expect(parsed.notes[1]).toMatchObject({
        kind: 'blocker',
        briefRevision: 2,
        ref: 'pnote_blocker_1',
        resolved: true,
        body: 'Resolved blocker text.',
      })
    })
  })

  describe('formatBriefFile round-trip (R3-S4)', () => {
    it('preserves exact bodyMarkdown (with or without leading newline) and headingless API Brief titles through parsePlanningFolder', () => {
      const noLeadingNewline = {
        key: '01-api-body',
        title: 'Phase One',
        bodyMarkdown: '# Phase One\n\nBody without leading newline.\n',
        scopePaths: ['apps/api/src/a.ts'],
      }
      const withLeadingNewline = {
        key: '02-hand-written',
        title: 'Phase Two',
        bodyMarkdown: '\n# Phase Two\n\nBody with leading blank line.\n',
        size: 'small',
      }
      const headingless = {
        key: '03-headingless',
        title: 'API Brief: No Heading #1',
        bodyMarkdown: 'Plain body text without any H1 heading.\n',
        scopePaths: ['sdk/src/planning-folder.ts'],
      }
      const mismatchedHeading = {
        key: '04-mismatched',
        title: 'Stored API Title',
        bodyMarkdown: '# 04-mismatched: Different Heading\n\nBody.\n',
      }

      const parsed = parsePlanningFolder([
        {
          path: 'briefs/01-api-body.md',
          content: formatBriefFile(noLeadingNewline, null),
        },
        {
          path: 'briefs/02-hand-written.md',
          content: formatBriefFile(withLeadingNewline, null),
        },
        {
          path: 'briefs/03-headingless.md',
          content: formatBriefFile(headingless, null),
        },
        {
          path: 'briefs/04-mismatched.md',
          content: formatBriefFile(mismatchedHeading, null),
        },
      ])

      expect(parsed.problems).toEqual([])
      const byKey = new Map(parsed.briefs.map((b) => [b.key, b]))
      expect(byKey.get('01-api-body')?.body).toBe(noLeadingNewline.bodyMarkdown)
      expect(byKey.get('01-api-body')?.title).toBe(noLeadingNewline.title)
      expect(byKey.get('02-hand-written')?.body).toBe(withLeadingNewline.bodyMarkdown)
      expect(byKey.get('02-hand-written')?.title).toBe(withLeadingNewline.title)
      expect(byKey.get('03-headingless')?.body).toBe(headingless.bodyMarkdown)
      expect(byKey.get('03-headingless')?.title).toBe(headingless.title)
      expect(byKey.get('04-mismatched')?.body).toBe(mismatchedHeading.bodyMarkdown)
      expect(byKey.get('04-mismatched')?.title).toBe(mismatchedHeading.title)
    })
  })
})

describe('an exported Decision file', () => {
  const exported = (phases: { number: number }[], kind = 'decision') =>
    parsePlanningFolder([
      {
        path: 'decisions/D01-quota.md',
        content: formatDecisionFile({
          number: 1,
          title: 'Quota',
          status: 'proposed',
          kind,
          phases,
          bodyMarkdown: 'A workspace has a quota.',
        }),
      },
    ]).decisions[0]!

  it('imports again with the same phases', () => {
    expect(exported([{ number: 2 }, { number: 5 }]).phases).toEqual([2, 5])
    // `all`, not a missing key, or a Brief that names it would add a phase.
    expect(exported([]).phases).toEqual([])
  })

  it('imports an open question as an open question', () => {
    expect(exported([], 'open-question').kind).toBe('open-question')
  })
})
