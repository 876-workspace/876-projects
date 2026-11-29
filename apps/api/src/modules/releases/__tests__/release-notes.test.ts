import { describe, expect, it } from 'vitest'
import {
  validateChangeEntrySummary,
  validateReleaseNotes,
} from '../release-notes-validator.js'
import { unapprovedNoteViews } from '../release-readiness.js'

describe('release-notes-validator', () => {
  it('flags empty or vague change-entry summaries', () => {
    for (const vague of ['', 'misc', 'fixes', 'updates', 'cleanup', 'refactor', 'wip', 'minor bug fixes']) {
      const warnings = validateChangeEntrySummary(vague)
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toMatchObject({
        code: 'notes/vague-entry',
        message: `Change entry '${vague}' is too vague for readers. Say what changed for the user.`,
      })
    }

    expect(
      validateChangeEntrySummary('Fix Safari OAuth callback redirect loop')
    ).toEqual([])
  })

  it('flags claims-shipped when release has no succeeded production deployment', () => {
    const warnings = validateReleaseNotes({
      unitName: 'api',
      version: '0.2.0',
      hasSucceededProdDeploy: false,
      nonPublicEntityKeys: [],
      entries: [
        {
          id: 'ce_1',
          summary: 'Faster login responses',
          issueIdentifier: 'PRJ-1',
          issueTitle: 'Optimize login',
        },
      ],
      notes: {
        public: {
          body: 'This feature is now live.\n\n- Faster login responses',
        },
      },
    })
    expect(warnings).toContainEqual({
      view: 'public',
      code: 'notes/claims-shipped',
      message:
        "This text says it is live, but api 0.2.0 has no succeeded production deployment. Write 'in this release' instead.",
    })

    const afterDeploy = validateReleaseNotes({
      unitName: 'api',
      version: '0.2.0',
      hasSucceededProdDeploy: true,
      nonPublicEntityKeys: [],
      entries: [
        {
          id: 'ce_1',
          summary: 'Faster login responses',
        },
      ],
      notes: {
        public: {
          body: 'This feature is now live.\n\n- Faster login responses',
        },
      },
    })
    expect(afterDeploy).toEqual([])
  })

  it('flags internal references only in public, upgrade, and store views', () => {
    const warnings = validateReleaseNotes({
      unitName: 'api',
      version: '0.2.0',
      hasSucceededProdDeploy: true,
      nonPublicEntityKeys: ['billing-worker', 'auth-service'],
      entries: [
        {
          id: 'ce_1',
          summary: 'Updated billing retry logic for webhook timeouts',
        },
      ],
      notes: {
        internal: {
          body: '- Fixed PRJ-12 in apps/api/src/billing-worker.ts using billing-worker for timeouts',
        },
        public: {
          body: '- Updated webhook timeouts via PRJ-12 in apps/api/src/index.ts with billing-worker',
        },
        store: {
          apple: { en: '- Webhook timeouts fixed (PRJ-99)' },
          google: { en: '- Updated timeouts' },
          generic: false,
        },
      },
    })

    expect(warnings.some((w) => w.view === 'internal')).toBe(false)
    expect(
      warnings.filter((w) => w.view === 'public' && w.code === 'notes/internal-reference').map((w) => w.message)
    ).toEqual([
      'Public text contains an internal reference (PRJ-12). Remove Issue keys, paths and internal names.',
      'Public text contains an internal reference (apps/api/src/index.ts). Remove Issue keys, paths and internal names.',
      'Public text contains an internal reference (billing-worker). Remove Issue keys, paths and internal names.',
    ])
    expect(
      warnings.filter((w) => w.view === 'store' && w.code === 'notes/internal-reference')
    ).toEqual([
      {
        view: 'store',
        locale: 'en',
        code: 'notes/internal-reference',
        message:
          'Public text contains an internal reference (PRJ-99). Remove Issue keys, paths and internal names.',
      },
    ])
  })

  it('flags unmatched bullets with notes/no-entry unless store uses generic text', () => {
    const warnings = validateReleaseNotes({
      unitName: 'api',
      version: '0.2.0',
      hasSucceededProdDeploy: true,
      nonPublicEntityKeys: [],
      entries: [
        {
          id: 'ce_1',
          summary: 'Add dark mode toggle in settings',
        },
      ],
      notes: {
        public: {
          body: '- Add dark mode toggle in settings\n- Invented phantom feature without entry',
        },
        store: {
          apple: { en: 'Bug fixes and improvements.' },
          google: { en: 'Bug fixes and improvements.' },
          generic: true,
        },
      },
    })
    expect(warnings).toEqual([
      {
        view: 'public',
        code: 'notes/no-entry',
        message:
          'This bullet does not match any change entry in this release. Remove it or record the change.',
      },
    ])
  })
})

describe('unapprovedNoteViews with store apple/google shape', () => {
  it('enforces public and store views when approval is public', () => {
    expect(unapprovedNoteViews(null, 'public')).toEqual(['public', 'store'])
    expect(
      unapprovedNoteViews(
        {
          public: { body: 'Public', state: 'approved' },
          store: {
            apple: { en: 'App store' },
            google: { en: 'Play store' },
            state: 'draft',
            generic: false,
          },
        },
        'public'
      )
    ).toEqual(['store'])
    expect(
      unapprovedNoteViews(
        {
          public: { body: 'Public', state: 'approved' },
          store: {
            apple: { en: 'App store' },
            google: { en: 'Play store' },
            state: 'approved',
            generic: false,
          },
        },
        'public'
      )
    ).toEqual([])
  })
})
