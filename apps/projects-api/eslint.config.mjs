import rootConfig from '../../eslint.config.mjs'
import { typesafetyRules } from '../../eslint.typesafety.mjs'

export default [
  ...rootConfig,
  ...typesafetyRules,
  {
    ignores: ['dist/**', 'src/db/generated/**', 'scripts/**'],
  },
  ...[
    ['plans', 'docs'],
    ['docs', 'plans'],
  ].map(([owner, forbidden]) => ({
    files: [`src/modules/${owner}/**/*.ts`],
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
                `**/${forbidden}/**`,
                `**/modules/${forbidden}/**`,
              ],
              message:
                'Plans and Docs have separate persistence and meet only through Runs.',
            },
          ],
        },
      ],
    },
  })),
  {
    files: ['src/**/*.ts'],
    ignores: ['src/modules/docs/**', '**/__tests__/**', 'src/db/generated/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'CallExpression[callee.object.object.name=/^(prisma|tx)$/][callee.object.property.name=/^docs[A-Z]/]',
          message:
            'Docs queries belong to the Docs repository; use the module service entrypoint.',
        },
      ],
    },
  },
]
