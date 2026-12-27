import { mkdir, mkdtemp, readdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { createSessionStore } from '../src/safe-store.js'
import { createSessionStore as rawStore } from '../src/store.js'

const roots: string[] = []
async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'tracker-move-'))
  roots.push(root)
  const raw = rawStore(root, 'source', { lockTimeoutMs: 0 })
  await raw.init({ version: 2, focus: null, returnTo: [], threads: [], workItems: [] }, {
    type: 'init',
    reason: 'keep',
  })
  return { root, raw, store: createSessionStore(root, 'source', { lockTimeoutMs: 0 }) }
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

it('moves the actual directory and preserves snapshot, history and auxiliary files', async () => {
  const { root, raw, store } = await setup()
  await writeFile(join(root, 'source', 'notes.md'), 'private note', { mode: 0o600 })
  const before = await raw.read()
  const history = await readFile(join(root, 'source', 'events.jsonl'), 'utf8')
  const preview = await store.previewMove('target')
  expect(preview.revision).toBe(1)
  expect(preview.snapshot).toEqual(before.snapshot)
  expect(await store.moveTo('target', preview.token)).toEqual(preview)
  expect(await readdir(root)).toEqual(['target'])
  expect(await rawStore(root, 'target').read()).toEqual(before)
  expect(await readFile(join(root, 'target', 'events.jsonl'), 'utf8')).toBe(history)
  expect(await readFile(join(root, 'target', 'notes.md'), 'utf8')).toBe('private note')
})

it('refuses stale confirmations and leaves source untouched', async () => {
  const { root, raw, store } = await setup()
  const preview = await store.previewMove('target')
  await raw.update(snapshot => ({ snapshot, event: { type: 'update' } }))
  await expect(store.moveTo('target', preview.token)).rejects.toThrow(/stale/i)
  expect((await raw.read()).revision).toBe(2)
  expect(await readdir(root)).toEqual(['source'])
})

it('rejects self, invalid IDs, occupied destinations and a busy source', async () => {
  const { root, raw, store } = await setup()
  for (const id of ['source', '../escape', '']) {
    await expect(store.previewMove(id)).rejects.toThrow()
  }
  const preview = await store.previewMove('target')
  await mkdir(join(root, 'target'), { mode: 0o700 })
  await expect(store.moveTo('target', preview.token)).rejects.toThrow()
  await expect(store.previewMove('target')).rejects.toThrow()
  await writeFile(join(root, 'target', 'snapshot.json'), 'corrupt', { mode: 0o600 })
  await expect(store.previewMove('target')).rejects.toThrow()
  await mkdir(join(root, 'source', 'session.lock'), { mode: 0o700 })
  await expect(store.previewMove('other')).rejects.toThrow(/lock/i)
  await rm(join(root, 'source', 'session.lock'), { recursive: true })
  expect((await raw.read()).revision).toBe(1)
})

it('rejects symlinks and replaced source identities without moving them', async () => {
  const { root, raw, store } = await setup()
  const preview = await store.previewMove('target')
  await symlink(join(root, 'source'), join(root, 'target'))
  await expect(store.moveTo('target', preview.token)).rejects.toThrow()
  await rm(join(root, 'target'))
  await rename(join(root, 'source'), join(root, 'old'))
  await raw.init({ version: 2, focus: null, returnTo: [], threads: [], workItems: [] }, {
    type: 'init',
  })
  await expect(store.moveTo('target', preview.token)).rejects.toThrow(/stale/i)
  expect((await raw.read()).revision).toBe(1)
})

it('allows only one concurrent source to claim a destination', async () => {
  const { root, store } = await setup()
  const otherRaw = rawStore(root, 'other', { lockTimeoutMs: 0 })
  await otherRaw.init({ version: 2, focus: null, returnTo: [], threads: [], workItems: [] }, {
    type: 'other',
  })
  const other = createSessionStore(root, 'other', { lockTimeoutMs: 0 })
  const [a, b] = await Promise.all([store.previewMove('target'), other.previewMove('target')])
  const results = await Promise.allSettled([
    store.moveTo('target', a.token),
    other.moveTo('target', b.token),
  ])
  expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
  expect(results.filter(result => result.status === 'rejected')).toHaveLength(1)
  const names = await readdir(root)
  expect(names).toHaveLength(2)
  expect(names).toContain('target')
  const survivor = names.find(name => name !== 'target')!
  expect((await rawStore(root, survivor).read()).revision).toBe(1)
  expect((await rawStore(root, 'target').read()).revision).toBe(1)
})

it('refuses unsafe source files and symlink source without changing state', async () => {
  const { root, raw, store } = await setup()
  const history = join(root, 'source', 'events.jsonl')
  const original = await readFile(history, 'utf8')
  await rm(history)
  await symlink(join(root, 'source', 'snapshot.json'), history)
  await expect(store.previewMove('target')).rejects.toThrow()
  await rm(history)
  await writeFile(history, original, { mode: 0o600 })
  await rename(join(root, 'source'), join(root, 'old'))
  await symlink(join(root, 'old'), join(root, 'source'))
  await expect(store.previewMove('target')).rejects.toThrow()
  expect((await rawStore(root, 'old').read()).revision).toBe(1)
  await rm(join(root, 'source'))
  await rename(join(root, 'old'), join(root, 'source'))
  expect((await raw.read()).revision).toBe(1)
})
