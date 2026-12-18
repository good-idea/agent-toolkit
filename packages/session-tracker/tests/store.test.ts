import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  symlink,
  unlink,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import type { Snapshot } from '../model.js'
import { createSessionStore } from '../store.js'

const roots: string[] = []
async function root() {
  const path = await mkdtemp(join(tmpdir(), 'tracker-'))
  roots.push(path)
  return path
}
function empty(): Snapshot {
  return { version: 1, focus: null, returnTo: [], threads: [], patches: [] }
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map(path => rm(path, { recursive: true, force: true })))
})

describe('session store', () => {
  it('distinguishes an absent session from incomplete existing storage without creating it', async () => {
    const dir = await root()
    const store = createSessionStore(join(dir, 'new-root'), 's')
    await expect(store.read()).rejects.toThrow('Session directory does not exist')
    expect(await readdir(dir)).toEqual([])

    await mkdir(join(dir, 'new-root', 's'), { recursive: true })
    await expect(store.read()).rejects.toThrow('Session snapshot or event history is missing')
    expect(await readdir(join(dir, 'new-root', 's'))).toEqual([])
    await writeFile(join(dir, 'new-root', 's', 'snapshot.json'), '{}')
    await expect(store.read()).rejects.toThrow('Session snapshot or event history is missing')
    expect(await readdir(join(dir, 'new-root', 's'))).toEqual(['snapshot.json'])
    await unlink(join(dir, 'new-root', 's', 'snapshot.json'))
    await writeFile(join(dir, 'new-root', 's', 'events.jsonl'), '')
    await expect(store.read()).rejects.toThrow('Session snapshot or event history is missing')
    expect(await readdir(join(dir, 'new-root', 's'))).toEqual(['events.jsonl'])
  })

  it('does not diagnose malformed storage as an absent session', async () => {
    const dir = await root()
    await symlink(join(dir, 'missing'), join(dir, 'dangling'))
    const store = createSessionStore(join(dir, 'dangling'), 's')
    await expect(store.read()).rejects.not.toThrow('Session directory does not exist')
    await expect(store.read()).rejects.toThrow()

    await mkdir(join(dir, 's'))
    await mkdir(join(dir, 's', 'events.jsonl'))
    await expect(createSessionStore(dir, 's').read()).rejects.toMatchObject({ code: 'EISDIR' })
  })

  it('reopens independent private sessions and retains structured history', async () => {
    const dir = await root()
    const a = createSessionStore(dir, '01')
    await a.init(empty(), { type: 'init' })
    await createSessionStore(dir, '02').init(empty(), { type: 'init' })
    await a.update(
      snapshot => ({
        snapshot: { ...snapshot, threads: [{ id: 'A', title: 'Work', status: 'active' }] },
        event: {
          type: 'thread',
          affectedId: 'A',
          transition: { from: 'planned', to: 'active' },
          reason: 'Start',
        },
      }),
    )
    const reopened = await createSessionStore(dir, '01').read()
    expect(reopened.revision).toBe(2)
    expect(reopened.snapshot.threads[0].id).toBe('A')
    expect(reopened.events[1]).toMatchObject({
      revision: 2,
      type: 'thread',
      affectedId: 'A',
      reason: 'Start',
    })
    expect((await createSessionStore(dir, '02').read()).snapshot.threads).toEqual([])
    expect(() => createSessionStore(dir, '../escape')).toThrow(/session ID/i)
    await expect(a.init(empty(), { type: 'init' })).rejects.toThrow()
  })

  it('serializes concurrent read-modify-write updates without losing revisions', async () => {
    const dir = await root()
    const store = createSessionStore(dir, 'session')
    await store.init(empty(), { type: 'init' })
    await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        createSessionStore(dir, 'session').update(
          snapshot => ({
            snapshot: {
              ...snapshot,
              threads: [...snapshot.threads, { id: `T${i}`, title: 'Work', status: 'planning' }],
            },
            event: { type: 'add', affectedId: `T${i}` },
          }),
        )),
    )
    const state = await store.read()
    expect(state.revision).toBe(13)
    expect(state.snapshot.threads).toHaveLength(12)
    expect(state.events.map(event => event.revision)).toEqual([
      1,
      2,
      3,
      4,
      5,
      6,
      7,
      8,
      9,
      10,
      11,
      12,
      13,
    ])
  })

  it.each(['missing', 'partial', 'gap', 'bad-json', 'duplicate'])(
    'refuses %s history without changing files',
    async kind => {
      const dir = await root()
      const store = createSessionStore(dir, 's')
      await store.init(empty(), { type: 'init' })
      await store.update(snapshot => ({ snapshot, event: { type: 'change' } }))
      const path = join(dir, 's', 'events.jsonl')
      const original = await readFile(path, 'utf8')
      const lines = original.trimEnd().split('\n')
      if (kind === 'missing') await unlink(path)
      if (kind === 'partial') await writeFile(path, original.slice(0, -1))
      if (kind === 'gap') await writeFile(path, `${lines[0]}\n`)
      if (kind === 'bad-json') await writeFile(path, `${lines[0]}\n{broken}\n`)
      if (kind === 'duplicate') await writeFile(path, `${lines[0]}\n${lines[0]}\n`)
      const before = kind === 'missing' ? null : await readFile(path, 'utf8')
      const snapshotBefore = await readFile(join(dir, 's', 'snapshot.json'), 'utf8')
      await expect(store.read()).rejects.toThrow(/history|incomplete/i)
      await expect(store.update(snapshot => ({ snapshot, event: { type: 'change' } }))).rejects
        .toThrow(
          /history|incomplete/i,
        )
      expect(await readFile(join(dir, 's', 'snapshot.json'), 'utf8')).toBe(snapshotBefore)
      if (before !== null) expect(await readFile(path, 'utf8')).toBe(before)
      else await expect(readFile(path)).rejects.toThrow()
    },
  )

  it('reports a post-replacement append failure and leaves the gap visible', async () => {
    const dir = await root()
    const store = createSessionStore(dir, 's')
    await store.init(empty(), { type: 'init' })
    const path = join(dir, 's', 'events.jsonl')
    const history = await readFile(path, 'utf8')
    await expect(store.update(async snapshot => {
      await unlink(path)
      await mkdir(path)
      return { snapshot, event: { type: 'change' } }
    })).rejects.toThrow(/likely committed.*re-read/i)
    await rm(path, { recursive: true })
    await writeFile(path, history)
    await expect(store.read()).rejects.toThrow(/gap/i)
    await expect(store.update(snapshot => ({ snapshot, event: { type: 'change' } }))).rejects
      .toThrow(/gap/i)
    expect(await readFile(path, 'utf8')).toBe(history)
  })

  it('waits for an in-flight writer instead of reading its intermediate state', async () => {
    const dir = await root()
    const store = createSessionStore(dir, 's')
    await store.init(empty(), { type: 'init' })
    let proceed!: () => void
    let entered!: () => void
    const ready = new Promise<void>(resolve => {
      entered = resolve
    })
    const gate = new Promise<void>(resolve => {
      proceed = resolve
    })
    const updating = store.update(async snapshot => {
      entered()
      await gate
      return { snapshot, event: { type: 'change' } }
    })
    await ready
    const reading = store.read()
    proceed()
    await updating
    expect((await reading).revision).toBe(2)
  })

  it.each(['resume', 'crash'])(
    'never steals an old lock from a subprocess after %s',
    async outcome => {
      const dir = await root()
      const store = createSessionStore(dir, 's', { lockTimeoutMs: 150 })
      await store.init(empty(), { type: 'init' })
      const child = spawn(process.execPath, [
        '--import',
        'tsx',
        fileURLToPath(new URL('./lock-holder.ts', import.meta.url)),
        dir,
      ], { stdio: ['pipe', 'pipe', 'pipe'] })
      try {
        const ready = await Promise.race([
          once(child.stdout, 'data').then(([data]) => String(data)),
          once(child, 'exit').then(([code]) => {
            throw new Error(`Lock holder exited: ${code}`)
          }),
        ])
        expect(ready).toContain('locked')
        const lockPath = join(dir, 's', 'session.lock')
        const old = new Date(0)
        await utimes(lockPath, old, old)
        if (outcome === 'crash') {
          child.kill('SIGKILL')
          await once(child, 'exit')
        }
        const before = await readFile(join(dir, 's', 'snapshot.json'), 'utf8')
        await expect(store.update(snapshot => ({ snapshot, event: { type: 'contender' } }))).rejects
          .toThrow(
            /Timed out waiting for session lock.*session\.lock.*no lock was stolen/,
          )
        expect(await readFile(join(dir, 's', 'snapshot.json'), 'utf8')).toBe(before)
        if (outcome === 'resume') {
          const exited = once(child, 'exit')
          child.stdin.end('continue')
          expect((await exited)[0]).toBe(0)
          const state = await store.read()
          expect(state.revision).toBe(2)
          expect(state.snapshot.threads[0].id).toBe('held')
          expect(state.events.map(event => event.revision)).toEqual([1, 2])
        } else {
          // Recovery is safe only after the owner has exited; read validates history.
          await rm(lockPath, { recursive: true })
          expect((await store.read()).revision).toBe(1)
        }
      } finally {
        if (child.exitCode === null && child.signalCode === null) {
          const exited = once(child, 'exit')
          child.kill('SIGKILL')
          await exited
        }
      }
    },
  )

  it('rejects invalid changes before replacing the snapshot', async () => {
    const dir = await root()
    const store = createSessionStore(dir, 's')
    await store.init(empty(), { type: 'init' })
    await expect(
      store.update(snapshot => ({
        snapshot: { ...snapshot, focus: 'missing' },
        event: { type: 'focus' },
      })),
    )
      .rejects.toThrow(/focus/i)
    expect((await store.read()).revision).toBe(1)
  })
})
