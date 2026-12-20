import { getAgentDir } from '@earendil-works/pi-coding-agent'
import { randomBytes } from 'node:crypto'
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

const ENV = 'AGENT_TOOLKIT_TAG_HANDOFF'
const MAX_AGE = 10 * 60 * 1000
const TOKEN = /^[a-f0-9]{64}$/

// This is a private, transient transport, not a database or an authorization boundary.
function directory(): string {
  const dir = join(getAgentDir(), 'session-tags-handoffs')
  try {
    mkdirSync(dir, { mode: 0o700 })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
  }
  const stat = lstatSync(dir)
  if (
    !stat.isDirectory() || stat.isSymbolicLink() || (stat.mode & 0o077) !== 0
    || (process.getuid && stat.uid !== process.getuid())
  ) throw new Error('Unsafe handoff directory')
  return dir
}
function cleanup(dir: string) {
  for (const name of readdirSync(dir)) {
    if (!TOKEN.test(name)) continue
    const path = join(dir, name)
    try {
      const stat = lstatSync(path)
      if (stat.isFile() && !stat.isSymbolicLink() && Date.now() - stat.mtimeMs > MAX_AGE) {
        unlinkSync(path)
      }
    } catch { /* Concurrent consumers and cleanup are expected. */ }
  }
}
function freshChild(
  data: unknown,
  parent: string,
): { child: string; env: Record<string, string> } | undefined {
  if (!data || typeof data !== 'object') return
  const event = data as Record<string, unknown>
  if (
    event.parent !== parent || !Array.isArray(event.args)
    || !event.args.every((x) => typeof x === 'string') || !event.env
    || typeof event.env !== 'object' || Array.isArray(event.env)
  ) return
  if ((event.env as Record<string, unknown>).PI_DELEGATE_PARENT !== parent) return
  const args = event.args as string[]
  if (
    args.some((arg) =>
      arg === '--session' || arg.startsWith('--session=') || arg === '--fork'
      || arg.startsWith('--fork=')
    )
  ) return
  const ids: string[] = []
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--session-id') ids.push(args[++i] ?? '')
    else if (args[i].startsWith('--session-id=')) ids.push(args[i].slice(13))
  }
  if (ids.length !== 1 || !ids[0] || ids[0].startsWith('-') || ids[0] === parent) return
  return { child: ids[0], env: event.env as Record<string, string> }
}
export function writeSquireHandoff(event: unknown, parent: string, tags: readonly string[]) {
  const launch = freshChild(event, parent)
  if (!launch) return
  const dir = directory()
  cleanup(dir)
  const token = randomBytes(32).toString('hex')
  const path = join(dir, token)
  writeFileSync(path, JSON.stringify({ parent, child: launch.child, tags, created: Date.now() }), {
    mode: 0o600,
    flag: 'wx',
  })
  launch.env[ENV] = token
}
export function consumeSquireHandoff(child: string): string[] | undefined {
  const token = process.env[ENV]
  // A later session in the same process must never reuse a launch token.
  delete process.env[ENV]
  if (token === undefined) return
  if (!TOKEN.test(token)) throw new Error('Invalid handoff')
  const dir = directory()
  cleanup(dir)
  const path = join(dir, token)
  let fd: number | undefined
  try {
    fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW)
    const stat = fstatSync(fd)
    if (
      !stat.isFile() || (stat.mode & 0o077) !== 0
      || (process.getuid && stat.uid !== process.getuid()) || stat.size > 1024 * 1024
    ) throw new Error('Invalid handoff')
    const value: unknown = JSON.parse(readFileSync(fd, 'utf8'))
    if (!value || typeof value !== 'object') throw new Error('Invalid handoff')
    const item = value as Record<string, unknown>
    if (
      item.child !== child || typeof item.parent !== 'string' || !item.parent
      || item.parent !== process.env.PI_DELEGATE_PARENT || typeof item.created !== 'number'
      || Date.now() - item.created > MAX_AGE || item.created > Date.now()
      || !Array.isArray(item.tags) || !item.tags.every((tag) => typeof tag === 'string')
    ) throw new Error('Invalid handoff')
    unlinkSync(path)
    return [...item.tags] as string[]
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}
