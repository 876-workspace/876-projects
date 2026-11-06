import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

// Run only against a disposable local database with migrations already applied.
const databaseUrl = process.env.PROJECTS_TEST_DATABASE_URL
if (!databaseUrl)
  throw new Error(
    'Set PROJECTS_TEST_DATABASE_URL to a disposable local test database.'
  )
const database = new URL(databaseUrl)
if (
  !['localhost', '127.0.0.1'].includes(database.hostname) ||
  !database.pathname.includes('test')
)
  throw new Error(
    'Self-hosted smoke requires a disposable loopback test database.'
  )

const root = resolve(import.meta.dirname, '..')
const directory = await mkdtemp(resolve(tmpdir(), 'projects-self-hosted-'))
const port = 45479
const base = `http://127.0.0.1:${port}`
const organizationId = `smoke_${randomBytes(6).toString('hex')}`
const secret = randomBytes(32).toString('hex')
const password = randomBytes(24).toString('hex')
const env = {
  ...process.env,
  NODE_ENV: 'production',
  PORT: String(port),
  LOG_LEVEL: 'silent',
  PROJECTS_DATABASE_URL: databaseUrl,
  PROJECTS_DIRECT_DATABASE_URL: databaseUrl,
  IDENTITY_PROVIDER: 'local',
  ENTITLEMENTS_PROVIDER: 'local',
  FLAGS_PROVIDER: 'local',
  STORAGE_PROVIDER: 'local',
  BILLING_PROVIDER: 'local',
  WORK_PROVIDER: 'local',
  TIME_PROVIDER: 'local',
  LOCAL_AUTH_SECRET: randomBytes(32).toString('hex'),
  LOCAL_SERVICE_KEY: secret,
  LOCAL_STORAGE_DIR: directory,
  LOCAL_STORAGE_URL: base,
  PROJECTS_WEB_URL: 'http://localhost:3008',
  LOCAL_ADMIN_EMAIL: `${organizationId}@example.test`,
  LOCAL_ADMIN_PASSWORD: password,
  LOCAL_ORGANIZATION_ID: organizationId,
  API_876_SECRET_KEY: '',
  API_URL: '',
  BILLING_API_URL: '',
  WORK_API_URL: '',
  STORAGE_API_URL: '',
  PROJECTS_PROVIDERS_ENTRY: '',
}
let server
let web
async function start() {
  server = spawn(process.execPath, ['apps/api/dist/server.js'], {
    cwd: root,
    env,
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  let diagnostic = ''
  server.stderr.on('data', (chunk) => {
    diagnostic = (diagnostic + chunk).slice(-3000)
  })
  for (let attempt = 0; attempt < 100; attempt++) {
    if (server.exitCode !== null)
      throw new Error(`API failed to start: ${diagnostic}`)
    try {
      if (
        (await fetch(`${base}/health`, { signal: AbortSignal.timeout(1000) }))
          .ok
      )
        return
    } catch {}
    await delay(200)
  }
  throw new Error('API health timed out.')
}
async function stop(child = server) {
  if (!child || child.exitCode !== null) return
  await new Promise((done) => {
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000)
    child.once('exit', () => {
      clearTimeout(timer)
      done()
    })
    child.kill('SIGTERM')
  })
}
async function call(path, body, token) {
  const response = await fetch(`${base}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: {
      'content-type': 'application/json',
      ...(token
        ? { authorization: `Bearer ${token}` }
        : { 'X-876-API-Key': secret }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const result = await response.json()
  assert.ok(
    response.ok,
    `${path}: HTTP ${response.status} (${result.error?.code ?? 'invalid response'})`
  )
  return result.data
}
try {
  const seeded = spawnSync('pnpm', ['local:seed-admin'], {
    cwd: root,
    env,
    encoding: 'utf8',
  })
  assert.equal(seeded.status, 0, `Local bootstrap failed: ${seeded.stderr}`)
  await start()
  const login = await call('/local/auth/login', {
    email: env.LOCAL_ADMIN_EMAIL,
    password,
    organizationId,
  })
  const session = await call('/local/auth/session', undefined, login.token)
  assert.equal(session.organization.id, organizationId)
  const prefix = `/v1/organizations/${organizationId}`
  const project = await call(`${prefix}/projects`, {
    name: 'Self-hosted smoke',
    key: 'SMOKE',
    status: 'active',
  })
  const issue = await call(`${prefix}/issues`, {
    title: 'Local issue persists',
    projectId: project.id,
  })
  assert.equal(
    (await call(`${prefix}/issues/${issue.id}`)).title,
    'Local issue persists'
  )
  if (process.env.PROJECTS_VERIFY_WEB === '1') {
    const webBase = 'http://localhost:45480'
    web = spawn(
      process.execPath,
      ['node_modules/next/dist/bin/next', 'start', '--port', '45480'],
      {
        cwd: root,
        env: { ...env, PROJECTS_API_URL: base, PROJECTS_PUBLIC_URL: webBase },
        stdio: ['ignore', 'ignore', 'pipe'],
      }
    )
    let webDiagnostic = ''
    web.stderr.on('data', (chunk) => {
      webDiagnostic = (webDiagnostic + chunk).slice(-3000)
    })
    let ready = false
    for (let attempt = 0; attempt < 150; attempt++) {
      if (web.exitCode !== null)
        throw new Error('The production web server exited before readiness.')
      try {
        if (
          (
            await fetch(`${webBase}/login`, {
              signal: AbortSignal.timeout(1000),
            })
          ).ok
        ) {
          ready = true
          break
        }
      } catch {}
      await delay(200)
    }
    assert.ok(
      ready,
      `The production web login page did not become ready: ${webDiagnostic}`
    )
    const { chromium } = await import('@playwright/test')
    const browser = await chromium.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    })
    try {
      const page = await browser.newPage()
      page.on('pageerror', (error) =>
        console.log('Browser script error:', error.message)
      )
      page.on('requestfailed', (request) => {
        if (request.failure()?.errorText === 'net::ERR_ABORTED') return
        console.log(
          'Browser request failed:',
          new URL(request.url()).pathname,
          request.failure()?.errorText
        )
      })
      page.on('response', async (response) => {
        if (
          response.url().includes('/api/local/auth/login') &&
          response.status() !== 200
        )
          console.log(
            'Browser login rejected:',
            response.status(),
            await response.text()
          )
      })
      await page.route('**/*', (route) => {
        const origin = new URL(route.request().url()).origin
        return origin === webBase || origin === base
          ? route.continue()
          : route.abort()
      })
      await page.goto(`${webBase}/login?returnTo=/projects`, {
        waitUntil: 'domcontentloaded',
        timeout: 60_000,
      })
      await page
        .getByLabel('Email', { exact: true })
        .fill(env.LOCAL_ADMIN_EMAIL)
      await page.getByLabel('Password', { exact: true }).fill(password)
      await page
        .getByLabel('Organization', { exact: true })
        .fill(organizationId)
      assert.ok(
        await page.locator('form').evaluate((form) => form.checkValidity())
      )
      await page.getByRole('button', { name: 'Sign in', exact: true }).click()
      try {
        await page.waitForURL(`${webBase}/projects`, { timeout: 30_000 })
      } catch (error) {
        console.log(
          'Login page state:',
          (await page.locator('body').innerText()).slice(-1800)
        )
        console.log(
          'Session cookie metadata:',
          (await page.context().cookies()).map(({ name, domain, secure }) => ({
            name,
            domain,
            secure,
          }))
        )
        console.log('Web diagnostics:', webDiagnostic)
        throw error
      }
      try {
        await page
          .getByText('Self-hosted smoke', { exact: true })
          .first()
          .waitFor()
      } catch (error) {
        console.log(
          'Projects page state:',
          (await page.locator('body').innerText()).slice(-4000)
        )
        console.log('Web diagnostics:', webDiagnostic)
        throw error
      }
      if (process.env.PROJECTS_VERIFY_HOSTED_UI === '1')
        await page
          .locator('[data-distribution="876-hosted"]')
          .waitFor({ state: 'visible' })
      const logoutStatus = await page.evaluate(
        async () => (await fetch('/api/auth/logout', { method: 'POST' })).status
      )
      assert.equal(logoutStatus, 200)
      await page.goto(`${webBase}/projects`)
      await page.waitForURL(/\/login(?:\?|$)/)
      console.log(
        'Production browser local sign-in, project read and sign-out passed with external requests blocked.'
      )
    } finally {
      await browser.close()
    }
    await stop(web)
  }
  const emptyOrganization = `${organizationId}_empty`
  const empty = await call('/v1/tenants/ensure', {
    organizationId: emptyOrganization,
  })
  assert.equal(
    empty.triageProjectId,
    null,
    'Bare ensure must create no project.'
  )
  const onboarded = await call('/v1/tenants/ensure', {
    organizationId: emptyOrganization,
    onboarding: true,
  })
  assert.ok(onboarded.triageProjectId, 'Delayed onboarding must create Triage.')
  assert.equal(
    (
      await call('/v1/tenants/ensure', {
        organizationId: emptyOrganization,
        onboarding: true,
      })
    ).triageProjectId,
    onboarded.triageProjectId
  )
  await stop()
  await start()
  assert.equal(
    (await call(`${prefix}/issues/${issue.id}`)).title,
    'Local issue persists'
  )
  await call('/local/auth/logout', {}, login.token)
  const revoked = await fetch(`${base}/local/auth/session`, {
    headers: { authorization: `Bearer ${login.token}` },
  })
  assert.equal(revoked.status, 401)
  console.log(
    'Self-hosted bootstrap, session, project/issue writes, empty ensure, delayed onboarding, restart persistence and revocation passed without 876 credentials.'
  )
} finally {
  await stop(web)
  await stop()
  await rm(directory, { recursive: true, force: true })
}
