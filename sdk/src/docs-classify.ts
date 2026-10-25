import type { DocsProjectProfile, DocsProjectType } from './docs-templates.js'

/** Shared allowlist: classification never needs source bodies. */
export function isDocsManifest(path: string): boolean {
  return /(?:^|\/)(?:package\.json|pnpm-workspace\.yaml|turbo\.json|Cargo\.toml|go\.mod|pyproject\.toml|Gemfile|pubspec\.yaml|AndroidManifest\.xml|Info\.plist|Dockerfile|Chart\.yaml|platformio\.ini|dbt_project\.yml|project\.godot|ProjectVersion\.txt|[^/]+\.(?:csproj|uproject|tf))$/.test(
    path
  )
}

/** Pure and deterministic: callers supply a timestamp; no filesystem or clock access.
 * Prototype is only a manifest signal: no test script/declaration and version 0.x,
 * or private with fewer than 20 declared package files. Unknown tests stay unknown.
 */
export function classifyDocsProject(
  files: readonly { path: string; content: string }[],
  classifiedAt = '1970-01-01T00:00:00.000Z'
): DocsProjectProfile {
  const directories = new Map<string, { path: string; content: string }[]>()
  for (const file of files) {
    const path = file.path.replace(/\\/g, '/').replace(/^\.\//, '')
    if (!isDocsManifest(path)) continue
    const directory = path.includes('/')
      ? path.slice(0, path.lastIndexOf('/'))
      : '.'
    const group = directories.get(directory) ?? []
    group.push({ ...file, path })
    directories.set(directory, group)
  }
  return {
    detectorVersion: 'docs-manifests-v2',
    classifiedAt,
    containers: [...directories.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([path, manifests]) => {
        const text = manifests
          .map((f) => `${f.path}\n${f.content}`)
          .join('\n')
          .toLowerCase()
        let pkg: {
          name?: string
          version?: string
          private?: boolean
          files?: string[]
          bin?: unknown
          scripts?: Record<string, string>
          dependencies?: Record<string, string>
          devDependencies?: Record<string, string>
          peerDependencies?: Record<string, string>
        } = {}
        try {
          const parsed: unknown = JSON.parse(
            manifests.find((f) => f.path.endsWith('package.json'))?.content ??
              '{}'
          )
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
            pkg = parsed as typeof pkg
        } catch {
          /* Malformed manifests still have filename signals. */
        }
        const deps = {
          ...pkg.dependencies,
          ...pkg.devDependencies,
          ...pkg.peerDependencies,
        }
        const has = (pattern: RegExp) => pattern.test(text)
        let type: DocsProjectType = 'library-sdk'
        let signal = 'manifest:library-default'
        const choose = (value: DocsProjectType, evidence: string) => {
          type = value
          signal = evidence
        }
        if (has(/platformio\.ini|arduino|esp-idf|stm32/))
          choose('embedded', 'embedded manifest')
        else if (
          has(
            /\.uproject|project\.godot|projectversion\.txt|unityengine|com\.unity/
          )
        )
          choose('game-engine', 'engine manifest')
        else if (has(/dbt_project|apache-airflow|dagster|prefect|pyspark/))
          choose('data-pipeline', 'pipeline dependency')
        else if (
          has(
            /pubspec\.yaml|androidmanifest|info\.plist|react-native|electron|tauri|maui|avalonia|usewpf|usewindowsforms/
          )
        )
          choose('mobile-desktop', 'application platform')
        else if (
          pkg.bin ||
          has(
            /commander|yargs|\bclap\b|\bcobra\b|\bclick\b|\[project.scripts\]|<outputtype>exe/
          )
        )
          choose('cli', pkg.bin ? 'package.bin' : 'CLI dependency')
        else if (
          pkg.peerDependencies?.react &&
          has(/components|stories|storybook/)
        )
          choose('ui-kit', 'react peer and component declarations')
        else if (has(/"next"|@remix-run|rails|nuxt|sveltekit/))
          choose('web-app', 'web framework')
        else if (
          (deps.react || deps.vue || deps.svelte) &&
          !pkg.peerDependencies?.react
        )
          choose('web-app', 'UI dependency')
        else if (
          has(
            /express|fastify|hono|openapi|fastapi|axum|actix-web|gin-gonic|microsoft.net.sdk.web/
          )
        )
          choose('service-api', 'API dependency')
        else if (has(/\.tf\b|chart\.yaml|dockerfile/) && !pkg.name)
          choose('infrastructure', 'deployment manifest')
        const tests =
          Boolean(pkg.scripts?.test) || has(/(?:^|["/\s])tests?(?:["/\s]|$)/)
        const prototype =
          !tests &&
          (/^0\./.test(
            pkg.version ??
              text.match(/version\s*=\s*["'](0\.[^"']+)/)?.[1] ??
              ''
          ) ||
            (pkg.private === true &&
              Array.isArray(pkg.files) &&
              pkg.files.length < 20))
        return {
          path,
          name:
            typeof pkg.name === 'string'
              ? pkg.name
              : (path.split('/').pop() ?? path),
          type,
          prototype,
          signals: [
            signal,
            ...(prototype ? ['prototype:manifest-only heuristic'] : []),
          ],
        }
      }),
  }
}
