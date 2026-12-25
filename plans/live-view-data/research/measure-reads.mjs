import { resolveDelegationApi } from '/root/wt/agent-tools-main/cli/dist/delegations-XN5G4BTA.js'
import { homedir } from 'node:os'
import { gzipSync } from 'node:zlib'
const api = await resolveDelegationApi(homedir())
const org = api.organizationId, u = api.userId, p = api.projects
const size = v => { const s = JSON.stringify(v ?? null); return [s.length, gzipSync(s).length] }
const org_ = { type: 'organization' }
const calls = {
  'agentSessions.list live 5 (Home)': () => p.agentSessions.list(org, { state: 'live', limit: 5 }),
  'agentSessions.list live 50 (Agents)': () => p.agentSessions.list(org, { state: 'live', limit: 50 }),
  'agentSessions/live': () => p.agentSessions.live ? p.agentSessions.live(org, { scope: 'team' }) : Promise.resolve({error:{code:'not in build'}}),
  'fleet.retrieve': () => p.delivery.fleet.retrieve(org),
  'homeDashboard.retrieve': () => p.homeDashboard.retrieve(org, u ? { assigneeUserId: u } : {}),
  'myWork.retrieve': () => u ? p.myWork.retrieve(org, u) : Promise.resolve({error:{code:'no user'}}),
  'metrics running+queued': () => p.metrics.query(org, { scope: org_, metrics: [{ key: 'executions-running' }, { key: 'executions-queued' }] }),
}
let keep
for (const [k, f] of Object.entries(calls)) {
  const t = []; let r
  for (let i = 0; i < 5; i++) { const a = performance.now(); try { r = await f() } catch (e) { r = { error: { code: String(e.name) } } } t.push(Math.round(performance.now() - a)) }
  console.log(k, '| ms', t.join(' '), '| error', r.error?.code ?? null, '| chars, gzip', size(r.data).join(', '))
  if (k.includes(' 50 ')) keep = r.data
}
const all = []; const walk = (s, d = 0) => { all.push(s); (s.children ?? []).forEach(c => walk(c, d + 1)) }
keep?.sessions?.forEach(s => walk(s))
const by = {}; for (const s of all) by[s.state + '/' + s.executionStatus] = (by[s.state + '/' + s.executionStatus] ?? 0) + 1
console.log('roots', keep?.sessions?.length, 'sessions', all.length, by)
const f = {}; for (const s of all) for (const [k, v] of Object.entries(s)) if (k !== 'children') f[k] = (f[k] ?? 0) + JSON.stringify(v ?? null).length + k.length + 4
console.log(Object.entries(f).sort((a, b) => b[1] - a[1]).slice(0, 16))
console.log('root sizes', keep?.sessions?.map(s => { let n = 0; const w = x => { n++; (x.children ?? []).forEach(w) }; w(s); return [n, JSON.stringify(s).length] }))
console.log('live tasks', all.filter(s=>s.state!=='ended').map(s=>[s.id.slice(-6), s.identity.harness.value, s.taskCounts.done+'/'+s.taskCounts.total, s.startedAt.slice(11,16), s.tasks?.map(t=>t.status[0]).join('')]))
const r = []; for (let i = 0; i < 5; i++) { const a = performance.now(); await fetch(api.baseUrl + '/health').then(x => x.text()).catch(() => 0); r.push(Math.round(performance.now() - a)) }
console.log('round trip /health', r.join(' '))
process.exit(0)
