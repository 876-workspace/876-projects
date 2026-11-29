import { spawn } from 'node:child_process'

const children = ['dev:web', 'dev:api'].map((script) =>
  spawn('pnpm', [script], { stdio: 'inherit' })
)
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => children.forEach((child) => child.kill(signal)))
}
for (const child of children) {
  child.on('exit', (code) => {
    children.forEach((other) => { if (other !== child) other.kill() })
    process.exitCode = code ?? 1
  })
}
