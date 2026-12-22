import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { createSessionStore } from '../src/store.js'

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

it.each([1, 3])(
  'refuses version %s for reads, updates, initialization and clear without changing files',
  async version => {
    const root = await mkdtemp(join(tmpdir(), 'tracker-version-'))
    roots.push(root)
    const store = createSessionStore(root, 'session')
    await store.init({ version: 2, focus: null, returnTo: [], threads: [], workItems: [] }, {
      type: 'init',
    })
    const path = join(root, 'session', 'snapshot.json')
    const history = join(root, 'session', 'events.jsonl')
    const raw = JSON.stringify({
      revision: 1,
      snapshot: {
        version,
        focus: '01',
        returnTo: [],
        threads: [{ id: '01', title: 'Prior thread', status: 'active' }],
        patches: [{
          id: '001',
          thread: '01',
          title: 'Prior work',
          status: 'waiting',
          review: {
            state: 'open',
            handoffId: 'round-1',
            worktree: '/tmp/project',
            branch: 'main',
            revision: 'a'.repeat(40),
            window: 'review',
            tuicrPath: '/tmp/review',
            checks: 'passed',
            next: 'review',
          },
        }],
      },
    })
    await writeFile(path, raw)
    const events = await readFile(history, 'utf8')
    await expect(store.read()).rejects.toThrow(/Unsupported snapshot version/)
    await expect(store.update(() => {
      throw new Error('must not run')
    })).rejects.toThrow(/Unsupported snapshot version/)
    await expect(
      store.init({ version: 2, focus: null, returnTo: [], threads: [], workItems: [] }, {
        type: 'init',
      }),
    ).rejects.toThrow()
    await expect(store.clear('session')).rejects.toThrow(/Unsupported snapshot version/)
    expect(await readFile(path, 'utf8')).toBe(raw)
    expect(await readFile(history, 'utf8')).toBe(events)
    expect((await readdir(join(root, 'session'))).sort()).toEqual(['events.jsonl', 'snapshot.json'])
  },
)

it.each(['empty', 'history-only', 'snapshot-only'])(
  'does not initialize an existing %s incomplete session',
  async kind => {
    const root = await mkdtemp(join(tmpdir(), 'tracker-incomplete-'))
    roots.push(root)
    const dir = join(root, 'session')
    await mkdir(dir)
    if (kind === 'history-only') await writeFile(join(dir, 'events.jsonl'), 'history')
    if (kind === 'snapshot-only') await writeFile(join(dir, 'snapshot.json'), 'snapshot')
    const before = await readdir(dir)
    const store = createSessionStore(root, 'session')
    await expect(store.read()).rejects.toThrow(/incomplete/)
    await expect(store.update(() => {
      throw new Error('must not run')
    })).rejects.toThrow(/incomplete/)
    await expect(
      store.init({ version: 2, focus: null, returnTo: [], threads: [], workItems: [] }, {
        type: 'init',
      }),
    ).rejects.toThrow()
    expect(await readdir(dir)).toEqual(before)
    for (const file of before) {
      expect(await readFile(join(dir, file), 'utf8')).toBe(
        file === 'events.jsonl' ? 'history' : 'snapshot',
      )
    }
  },
)

it.each(['open', 'completed', 'superseded'])(
  'rejects legacy v2 Tuicr %s state without modifying snapshot or history',
  async state => {
    const root = await mkdtemp(join(tmpdir(), 'tracker-legacy-'))
    roots.push(root)
    const store = createSessionStore(root, 'session')
    await store.init({ version: 2, focus: null, returnTo: [], threads: [], workItems: [] }, {
      type: 'init',
    })
    const path = join(root, 'session', 'snapshot.json')
    const history = join(root, 'session', 'events.jsonl')
    const handoff = {
      state: state === 'open' ? 'open' : 'completed',
      handoffId: '1b4e28ba-2fa1-4b7a-b38b-82c1f1493321',
      worktree: '/tmp/project',
      branch: 'main',
      revision: 'a'.repeat(40),
      window: 'review',
      tuicrPath: '/tmp/review',
      checks: 'passed',
      next: 'review',
      ...(state === 'open' ? {} : { outcome: 'approved' }),
    }
    const raw = JSON.stringify({
      revision: 1,
      snapshot: {
        version: 2,
        focus: null,
        returnTo: [],
        threads: [{ id: 't', title: 'Thread', status: 'active' }],
        workItems: [{
          id: 'p',
          thread: 't',
          title: 'Work',
          status: 'waiting',
          review: state === 'superseded'
            ? { state: 'superseded', previous: handoff, next: 'review' }
            : handoff,
        }],
      },
    })
    await writeFile(path, raw)
    const events = await readFile(history, 'utf8')
    await expect(store.read()).rejects.toThrow()
    await expect(store.update(() => {
      throw new Error('must not run')
    })).rejects.toThrow(/Invalid snapshot/)
    await expect(store.clear('session')).rejects.toThrow()
    expect(await readFile(path, 'utf8')).toBe(raw)
    expect(await readFile(history, 'utf8')).toBe(events)
  },
)
