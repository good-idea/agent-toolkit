import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const pkg = fileURLToPath(new URL('..', import.meta.url))
const temp = mkdtempSync(join(tmpdir(), 'tracker-packed-consumer-'))
const run = (command, args, options = {}) =>
  execFileSync(command, args, {
    cwd: temp,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  })
try {
  run('pnpm', ['--dir', pkg, 'pack', '--pack-destination', temp])
  const archive = join(temp, 'good-idea-session-tracker-0.1.0.tgz')
  writeFileSync(join(temp, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
  run('pnpm', ['add', '--offline', '--ignore-scripts', archive])
  const tree = JSON.parse(run('pnpm', ['list', '--depth', 'Infinity', '--json']))
  const names = new Set()
  function collect(deps) {
    for (const [name, item] of Object.entries(deps ?? {})) {
      names.add(name)
      collect(item.dependencies)
    }
  }
  collect(tree[0].dependencies)
  const expected = new Set(['@good-idea/session-tracker', 'commander', 'zod'])
  for (const name of names) {
    if (!expected.has(name)) throw new Error(`Unexpected dependency: ${name}`)
  }
  for (const name of expected) if (!names.has(name)) throw new Error(`Missing dependency: ${name}`)
  const agent = join(temp, 'agent')
  const env = { ...process.env, PI_CODING_AGENT_DIR: agent, PI_SESSION_ID: 'smoke' }
  const bin = resolve(temp, 'node_modules/.bin/session-tracker')
  run(bin, ['init'], { env })
  const script = `import { executeTracker } from '@good-idea/session-tracker';\n`
    + `const snapshot = await executeTracker({ type: 'show' }, { root: ${
      JSON.stringify(join(agent, 'session-tracker'))
    }, sessionId: 'smoke' });\n`
    + `if (snapshot.version !== 2) throw new Error('wrong snapshot');\n`
  writeFileSync(join(temp, 'consumer.mjs'), script)
  run(process.execPath, ['consumer.mjs'])
  const snapshot = JSON.parse(
    readFileSync(join(agent, 'session-tracker/smoke/snapshot.json'), 'utf8'),
  )
  if (snapshot.snapshot.version !== 2) throw new Error('bin did not write expected snapshot')
  console.log('Packed standalone import and bin passed (offline, no harness dependencies).')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
