import rootConfig from '../../eslint.config.mjs'
import { typesafetyRules } from '../../eslint.typesafety.mjs'

export default [
  ...rootConfig,
  ...typesafetyRules,
  {
    ignores: ['dist/**', 'src/server/db/generated/**', 'scripts/**'],
  },
  // Plans and Docs run on separate persistence and meet only through Runs.
  // Flat config merges whole rule values from later matching entries, so the
  // src-wide selector block is listed first and each module-scoped block
  // below carries its full selector set, not just its additions.
  ...(() => {
    const delegatePrefixes = {
      docs: 'docs|Docs',
      plans: 'plan|Plan',
    }
    // Direct Docs model queries outside the Docs repository.
    const directDocsQuery = {
      selector:
        'CallExpression[callee.object.object.name=/^(prisma|tx|db)$/][callee.object.property.name=/^docs[A-Z]/]',
      message:
        'Docs queries belong to the Docs repository; use the module service entrypoint.',
    }
    const forbiddenSelectors = (owner, forbidden) => {
      const entries = [
        // Dynamic imports bypass no-restricted-imports entirely: flag any
        // specifier whose path segment resolves into the forbidden module
        // (relative nests, absolute paths and package aliases alike).
        {
          selector: `ImportExpression[source.value=/${forbidden}[.]|${forbidden}[\\/]|${forbidden}$/]`,
          message:
            'Cross-module access loads only the public module entrypoint; module internals load inside the owning module.',
        },
        // Destructuring pulls the forbidden domain's model delegates out of
        // the shared client and hides the domain origin from later calls.
        {
          selector: `VariableDeclarator[id.type='ObjectPattern'][init.name=/^(prisma|tx|db)$/] Property[key.name=/^(${delegatePrefixes[forbidden]})[A-Z_]/]`,
          message:
            'Queries for another domain belong to that domain repository; use its module entrypoint.',
        },
      ]
      // Docs module owns its own model delegates, so keep the generic rule
      // only where the Docs repository is not the owner.
      if (owner !== 'docs') entries.unshift(directDocsQuery)
      return ['error', ...entries]
    }
    return [
      {
        files: ['src/server/**/*.ts'],
        ignores: [
          'src/server/modules/docs/**',
          '**/__tests__/**',
          'src/server/db/generated/**',
        ],
        rules: {
          'no-restricted-syntax': ['error', directDocsQuery],
        },
      },
      ...[
        ['plans', 'docs'],
        ['docs', 'plans'],
      ].map(([owner, forbidden]) => ({
        files: [`src/server/modules/${owner}/**/*.ts`],
        ignores: ['**/__tests__/**'],
        rules: {
          'no-restricted-imports': [
            'error',
            {
              patterns: [
                {
                  group: [
                    `../${forbidden}`,
                    `../${forbidden}/**`,
                    `**/${forbidden}`,
                    `**/${forbidden}/**`,
                    `**/modules/${forbidden}/**`,
                  ],
                  message:
                    'Plans and Docs have separate persistence and meet only through Runs.',
                },
              ],
            },
          ],
          'no-restricted-syntax': forbiddenSelectors(owner, forbidden),
        },
      })),
    ]
  })(),
]
