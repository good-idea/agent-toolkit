import { spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { runProgram } from '../src/program.js'
import { createTestTracker } from './cli-harness.js'

test('the CLI starts without a session for help but requires environment identity for commands', () => {
  const { root, env } = createTestTracker()
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [
      '--import',
      import.meta.resolve('tsx'),
      fileURLToPath(new URL('../cli.ts', import.meta.url)),
      ...args,
    ], { encoding: 'utf8', env: { ...env, PI_SESSION_ID: '' } })
  expect(run('--help').status).toBe(0)
  const missing = run('init')
  expect(missing.status).not.toBe(0)
  expect(missing.stderr).toContain('PI_SESSION_ID')
  expect(existsSync(join(root, 'session-tracker'))).toBe(false)
})

test('a new CLI process resumes the session and cannot read another session', async () => {
  const { root, env, json } = createTestTracker('session-1')
  await json('init')
  await json('thread-create', { parent: null, id: '01', title: 'Main', status: 'active' })
  await json('focus', '01')
  const run = (session: string, ...args: string[]) =>
    spawnSync(process.execPath, [
      '--import',
      import.meta.resolve('tsx'),
      fileURLToPath(new URL('../cli.ts', import.meta.url)),
      ...args,
    ], { encoding: 'utf8', cwd: root, env: { ...env, PI_SESSION_ID: session, PATH: '' } })
  const resumed = run('session-1', 'show')
  expect(resumed.status).toBe(0)
  expect(JSON.parse(resumed.stdout).focus).toBe('01')
  expect(run('session-2', 'show').status).not.toBe(0)
  expect(run('session-2', 'init').status).toBe(0)
  expect(JSON.parse(run('session-2', 'show').stdout).threads).toEqual([])
})

test('focus returns to the previous thread and records the transition', async () => {
  const { root, json } = createTestTracker()
  await json('init')
  await json('thread-create', { parent: null, id: '01', title: 'Main', status: 'active' })
  await json('thread-create', { parent: null, id: '02', title: 'Detour', status: 'parked' })
  await json('focus', '01')
  expect((await json('focus', '02')).returnTo).toEqual(['01'])
  expect((await json('return')).focus).toBe('01')
  const history = readFileSync(join(root, 'session-tracker/s/events.jsonl'), 'utf8').trim().split(
    '\n',
  ).map(line => JSON.parse(line))
  expect(history.find(event => event.type === 'return')).toMatchObject({
    affectedId: '01',
    transition: { from: '02', to: '01' },
  })
})

test('review choice is recorded without changing readiness', async () => {
  const { root, json } = createTestTracker()
  await json('init')
  await json('thread-create', { parent: null, id: '01', title: 'Main', status: 'active' })
  await json('work-item-create', { id: '001', title: 'WorkItem', thread: '01', status: 'ready' })
  await json(
    'work-item-update',
    '001',
    { reviewMode: 'human', standalone: true },
    '--reason',
    'Needs review',
    '--reference',
    'notes.md#review',
  )
  expect((await json('show')).workItems[0]).toMatchObject({
    id: '001',
    status: 'ready',
    reviewMode: 'human',
    standalone: true,
  })
  const history = readFileSync(join(root, 'session-tracker/s/events.jsonl'), 'utf8').trim().split(
    '\n',
  ).map(line => JSON.parse(line))
  const event = history.find(event => event.type === 'work-item-update')
  expect(event).toMatchObject({
    affectedId: '001',
    reason: 'Needs review',
    reference: 'notes.md#review',
  })
  expect(JSON.parse(event.transition.from)).toEqual({ reviewMode: null, standalone: null })
  expect(JSON.parse(event.transition.to)).toEqual({ reviewMode: 'human', standalone: true })
})

test('bad requests and missing identity cannot mutate an existing session', async () => {
  const { root, env, run } = createTestTracker()
  expect((await run('init')).exitCode).toBe(0)
  const path = join(root, 'session-tracker/s')
  const before = [
    readFileSync(join(path, 'snapshot.json'), 'utf8'),
    readFileSync(join(path, 'events.jsonl'), 'utf8'),
  ]
  for (
    const args of [
      ['thread-create', '{"parent":null,"id":"bad/id","title":"X","status":"active"}'],
      ['work-item-create', '{"id":"01","title":"X","thread":"missing","status":"ready"}'],
      ['focus', 'missing'],
      ['return'],
      ['batch-authorize', 'missing'],
      ['thread-create', '{}'],
      ['thread-create', 'not-json'],
      ['init'],
      ['show', 'extra'],
      [
        'thread-create',
        '{"parent":null,"id":"x","title":"X","status":"active"}',
        '--reason',
        '--unknown',
      ],
      [
        'thread-create',
        '{"parent":null,"id":"x","title":"X","status":"active"}',
        '--reason',
        '--reference',
        'ref',
      ],
      [
        'thread-create',
        '{"parent":null,"id":"x","title":"X","status":"active"}',
        '--reference',
        '--reason',
        'why',
      ],
    ]
  ) expect((await run(...args)).exitCode, args.join(' ')).not.toBe(0)
  expect((await runProgram(['show'], { ...env, PI_SESSION_ID: '' })).exitCode).not.toBe(0)
  expect((await runProgram(['show'], { ...env, PI_CODING_AGENT_DIR: 'relative' })).exitCode).not
    .toBe(0)
  expect([
    readFileSync(join(path, 'snapshot.json'), 'utf8'),
    readFileSync(join(path, 'events.jsonl'), 'utf8'),
  ]).toEqual(before)
})

test('history captures normalized saved fields and explicit removals', async () => {
  const { root, json } = createTestTracker()
  await json('init')
  await json('thread-create', {
    parent: null,
    id: '01',
    title: '  Initial  ',
    status: 'active',
    next: '  next  ',
    references: [' ref '],
  })
  await json('thread-update', '01', { title: ' Changed ', next: null, references: [' new '] })
  const events = readFileSync(join(root, 'session-tracker/s/events.jsonl'), 'utf8').trim().split(
    '\n',
  ).map(line => JSON.parse(line))
  expect(JSON.parse(events[1].transition.to)).toEqual({
    id: '01',
    title: 'Initial',
    status: 'active',
    next: 'next',
    references: ['ref'],
  })
  expect(JSON.parse(events[2].transition.from)).toEqual({
    title: 'Initial',
    next: 'next',
    references: ['ref'],
  })
  expect(JSON.parse(events[2].transition.to)).toEqual({
    title: 'Changed',
    next: null,
    references: ['new'],
  })
})

test('rejects checkout ancestry, symlink escapes and shared tracker data before mutation', async () => {
  const { root, env } = createTestTracker()
  const run = (override: NodeJS.ProcessEnv, command = 'init') =>
    runProgram([command], { ...env, ...override })
  const repo = join(root, 'repo')
  mkdirSync(join(repo, '.git'), { recursive: true })
  expect((await run({ PI_CODING_AGENT_DIR: join(repo, 'missing', 'agent') })).exitCode).not.toBe(0)
  expect(existsSync(join(repo, 'missing'))).toBe(false)
  symlinkSync(repo, join(root, 'link'))
  expect((await run({ PI_CODING_AGENT_DIR: join(root, 'link', 'missing') })).exitCode).not.toBe(0)
  expect((await run({ PI_CODING_AGENT_DIR: undefined, HOME: repo })).exitCode).not.toBe(0)
  expect(existsSync(join(repo, '.pi'))).toBe(false)
  mkdirSync(join(root, 'session-tracker'), { mode: 0o755 })
  chmodSync(join(root, 'session-tracker'), 0o755)
  expect((await run({})).exitCode).not.toBe(0)
  expect(existsSync(join(root, 'session-tracker/s'))).toBe(false)
  chmodSync(join(root, 'session-tracker'), 0o700)
  expect((await run({})).exitCode).toBe(0)
  const session = join(root, 'session-tracker/s')
  chmodSync(session, 0o755)
  expect((await run({}, 'show')).exitCode).not.toBe(0)
  chmodSync(session, 0o700)
  const snapshot = join(session, 'snapshot.json')
  chmodSync(snapshot, 0o644)
  expect((await run({}, 'show')).exitCode).not.toBe(0)
  chmodSync(snapshot, 0o600)
  renameSync(snapshot, join(root, 'saved'))
  symlinkSync(join(root, 'saved'), snapshot)
  expect((await run({}, 'show')).exitCode).not.toBe(0)
  expect(readFileSync(join(root, 'saved'), 'utf8')).toContain('"revision": 1')
  rmSync(snapshot)
  renameSync(join(root, 'saved'), snapshot)
  renameSync(session, join(root, 'saved-session'))
  symlinkSync(join(root, 'saved-session'), session)
  expect((await run({}, 'show')).exitCode).not.toBe(0)
  rmSync(session)
  renameSync(join(root, 'saved-session'), session)
  renameSync(join(root, 'session-tracker'), join(root, 'saved-tracker'))
  symlinkSync(join(root, 'saved-tracker'), join(root, 'session-tracker'))
  expect((await run({}, 'show')).exitCode).not.toBe(0)
})

test('rejects a writable nonsticky ancestor even when the tracker directory is private', async () => {
  const { root, env } = createTestTracker()
  const parent = join(root, 'shared')
  const agent = join(parent, 'agent')
  mkdirSync(agent, { recursive: true, mode: 0o700 })
  const run = (dir: string) => runProgram(['init'], { ...env, PI_CODING_AGENT_DIR: dir })
  chmodSync(parent, 0o777)
  expect((await run(agent)).exitCode).not.toBe(0)
  expect(existsSync(join(agent, 'session-tracker'))).toBe(false)
  symlinkSync(agent, join(root, 'alias'))
  expect((await run(join(root, 'alias'))).exitCode).not.toBe(0)
  const privateAgent = join(root, 'private-agent')
  mkdirSync(privateAgent, { mode: 0o700 })
  symlinkSync(privateAgent, join(parent, 'alias'))
  expect((await run(join(parent, 'alias'))).exitCode).not.toBe(0)
  expect(existsSync(join(privateAgent, 'session-tracker'))).toBe(false)
  chmodSync(parent, 0o1777)
  expect((await run(agent)).exitCode).toBe(0)
})

test('status reads the stored snapshot without changing it or history and show remains unchanged', async () => {
  const { root, env, run, json } = createTestTracker()
  await json('init')
  await json('thread-create', {
    parent: null,
    id: 't',
    title: 'Main',
    status: 'active',
    references: ['/missing/notes.md'],
  })
  await json('focus', 't')
  await json('work-item-create', {
    id: '01',
    thread: 't',
    title: 'First',
    status: 'ready',
    reviewMode: 'human',
  })
  const dir = join(root, 'session-tracker/s')
  const before = ['snapshot.json', 'events.jsonl'].map(file =>
    readFileSync(join(dir, file), 'utf8')
  )
  const standalone = spawnSync(process.execPath, [
    '--import',
    import.meta.resolve('tsx'),
    fileURLToPath(new URL('../cli.ts', import.meta.url)),
    'status',
  ], {
    encoding: 'utf8',
    cwd: root,
    env: { ...env, PATH: '' },
  })
  expect(standalone.status).toBe(0)
  expect(standalone.stdout).toContain('Focus: t')
  const show = await json('show')
  const status = await run('status')
  expect(status.exitCode).toBe(0)
  expect(status.stdout).toContain('Focus: t')
  expect(status.stdout).toContain('| 01 | First | t | ready | human | no |')
  const actionable = await json('status', '--view', 'actionable', '--json')
  expect(actionable.workItems).toMatchObject([{ id: '01', status: 'ready' }])
  expect((await json('status', '--view', 'attention', '--json')).workItems).toEqual(
    [],
  )
  expect(show.workItems[0]).toEqual({
    id: '01',
    title: 'First',
    thread: 't',
    status: 'ready',
    reviewMode: 'human',
  })
  expect((await run('status', '--view', 'bad')).exitCode).not.toBe(0)
  expect((await run('show', '--json')).exitCode).not.toBe(0)
  expect((await run('status', '--reason', 'x')).exitCode).not.toBe(0)
  expect(['snapshot.json', 'events.jsonl'].map(file => readFileSync(join(dir, file), 'utf8')))
    .toEqual(before)
})

test('uninitialized reads and updates fail without creating tracker directories', async () => {
  const { root, run } = createTestTracker('missing')
  for (const args of [['status'], ['show'], ['focus', 't']]) {
    const result = await run(...args)
    expect(result.exitCode).not.toBe(0)
    expect(result.stderr).toContain('Session directory does not exist')
    expect(existsSync(join(root, 'session-tracker'))).toBe(false)
  }
  expect((await run('init')).exitCode).toBe(0)
  expect((await run('status')).exitCode).toBe(0)
})

test('clear only previews and rejected confirmation cannot delete tracker or external data', async () => {
  const { root, env, run, json } = createTestTracker('session-01')
  const dir = join(root, 'session-tracker/session-01')
  const absentPreview = await run('clear')
  expect(absentPreview.exitCode).toBe(0)
  expect(existsSync(join(root, 'session-tracker'))).toBe(false)
  expect(
    (await runProgram(['clear', '--confirm', 'session-01'], {
      ...env,
      PI_SESSION_ID: '../invalid',
    })).exitCode,
  ).not.toBe(0)
  const external = join(root, 'external.md')
  writeFileSync(external, 'external')
  await json('init')
  await json('thread-create', {
    parent: null,
    id: 't',
    title: 'Work',
    status: 'active',
    references: [external],
  })
  writeFileSync(join(dir, 'context.md'), 'notes', { mode: 0o600 })
  const otherEnv = { ...env, PI_SESSION_ID: 'other' }
  expect((await runProgram(['init'], otherEnv)).exitCode).toBe(0)
  const before = ['snapshot.json', 'events.jsonl', 'context.md'].map(file =>
    readFileSync(join(dir, file), 'utf8')
  )
  const preview = await run('clear')
  expect(preview.exitCode).toBe(0)
  expect(preview.stdout).toContain('session-01')
  expect(preview.stdout).toContain(dir)
  expect(preview.stdout).toMatch(/history/i)
  expect(preview.stdout).toMatch(/notes/i)
  for (
    const args of [
      ['clear', '--confirm', 'other'],
      ['clear', '--confirm', ' session-01'],
      ['clear', '--confirm'],
      ['clear', '--confirm', ''],
      ['clear', '--confirm', '--json'],
      ['clear', '--confirm', 'session-01', '--confirm', 'session-01'],
      ['clear', '--confirm', 'wrong', '--confirm', 'session-01'],
      ['--confirm', 'session-01', 'clear'],
      ['clear', 'extra'],
      ['clear', '--reason', 'x'],
      ['--reference', 'x', 'clear'],
      ['clear', '--view', 'full'],
      ['clear', '--json'],
      ['clear', '--unknown'],
    ]
  ) {
    expect((await run(...args)).exitCode, args.join(' ')).not.toBe(0)
  }
  expect(
    ['snapshot.json', 'events.jsonl', 'context.md'].map(file =>
      readFileSync(join(dir, file), 'utf8')
    ),
  ).toEqual(before)
  expect((await run('clear', '--confirm', 'session-01')).exitCode).not.toBe(0)
  expect(existsSync(dir)).toBe(true)
  expect(
    ['snapshot.json', 'events.jsonl', 'context.md'].map(file =>
      readFileSync(join(dir, file), 'utf8')
    ),
  ).toEqual(before)
  expect(readFileSync(external, 'utf8')).toBe('external')
  expect((await runProgram(['show'], otherEnv)).exitCode).toBe(0)
})

test('clear help describes preview without offering a deletion command', async () => {
  const help = await runProgram(['clear', '--help'], {})
  expect(help.exitCode).toBe(0)
  expect(help.stdout).toMatch(/preview/i)
  expect(help.stdout).not.toContain('--confirm')
  expect((await runProgram(['--help'], {})).stdout).toContain('clear')
})

test('an empty session directory is incomplete, not absent, and is not mutated', async () => {
  const { root, run } = createTestTracker('incomplete')
  const dir = join(root, 'session-tracker/incomplete')
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  for (const args of [['show'], ['focus', 't']]) {
    const result = await run(...args)
    expect(result.exitCode).not.toBe(0)
    expect(result.stderr).toContain('session is incomplete')
    expect(readdirSync(dir)).toEqual([])
  }
})

async function reviewSession() {
  const { root, run, json: ok } = createTestTracker('review')
  await ok('init')
  await ok('thread-create', { parent: null, id: 't', title: 'Work', status: 'active' })
  for (const id of ['01', '02']) {
    await ok('work-item-create', { id, title: id, thread: 't', status: 'ready' })
  }
  return { root, run, ok }
}

const revision = `${'b'.repeat(40)}..${'a'.repeat(40)}`
const viewer = (range: string, path = '/tmp/one.json') => ({
  target: `commit:${range.split('..').at(-1)}`,
  windowId: path === '/tmp/two.json' ? '@2' : '@1',
  paneId: path === '/tmp/two.json' ? '%3' : '%2',
})
const pinned = (sha: string) =>
  sha.includes('..') || sha === 'main' ? sha : `${'b'.repeat(40)}..${sha}`
const reviewPath = '/tmp/one.json'
const openReview = (sha = revision, path = reviewPath) => ({
  state: 'open',
  worktree: '/tmp/worktree',
  branch: 'feature',
  checks: 'tests passed',
  next: 'Await reviewer',
  revision: pinned(sha),
  lumiere: viewer(pinned(sha), path),
  window: 's:1 review',
})
const outcome = (handoffId: string, result = 'approved') => ({
  handoffId,
  revision,
  lumiere: viewer(revision),
  outcome: result,
  next: 'Follow up',
})

test('a permission blocker calls for attention while independent work remains actionable', async () => {
  const { ok } = await reviewSession()
  await ok(
    'review-set',
    '01',
    {
      state: 'blocked',
      worktree: '/tmp/worktree',
      branch: 'feature',
      checks: 'pending',
      next: 'Ask user',
      reason: 'Need permission to stage',
      humanAction: 'Allow staging',
    },
  )
  expect(
    (await ok('status', '--view', 'attention', '--json')).workItems.map((p: { id: string }) =>
      p.id
    ),
  ).toEqual(['01'])
  expect(
    (await ok('status', '--view', 'actionable', '--json')).workItems.map((p: { id: string }) =>
      p.id
    ),
  ).toEqual(['02'])
  await ok('review-set', '01', openReview())
  await ok('review-set', '02', openReview('c'.repeat(40), '/tmp/two.json'))
  expect((await ok('status', '--view', 'actionable', '--json')).workItems).toEqual([])
  expect(
    (await ok('status', '--view', 'attention', '--json')).workItems.map((p: { id: string }) =>
      p.id
    ),
  ).toEqual(['01', '02'])
})

test('reopening a review rejects stale feedback and direct approval, preserving the new handoff', async () => {
  const { run, ok } = await reviewSession()
  const first = (await ok('review-set', '01', openReview())).workItems[0].review.handoffId
  await ok('review-complete', '01', outcome(first))
  expect((await ok('show')).workItems[0].status).toBe('done')
  expect(
    (await ok(
      'review-set',
      '01',
      {
        state: 'blocked',
        worktree: '/tmp/worktree',
        branch: 'feature',
        checks: 'pending',
        next: 'Ask',
        reason: 'Permission needed',
        revision,
      },
    )).workItems[0].status,
  ).toBe('blocked')
  const reopened = (await ok('review-set', '01', openReview())).workItems[0]
  expect(reopened.review.handoffId).not.toBe(first)
  expect((await run('work-item-update', '01', { status: 'done' })).exitCode).not
    .toBe(0)
  expect((await run('review-complete', '01', outcome(first))).exitCode).not.toBe(0)
  expect((await ok('show')).workItems[0].review.handoffId).toBe(reopened.review.handoffId)
  const result = await ok(
    'review-complete',
    '01',
    outcome(reopened.review.handoffId, 'changes-requested'),
  )
  expect(result.workItems[0]).toMatchObject({
    status: 'ready',
    review: { outcome: 'changes-requested' },
  })
  expect((await run('work-item-update', '01', { status: 'done' })).exitCode).not
    .toBe(0)
  await ok('work-item-update', '01', { status: 'waiting', needsHuman: true })
  expect(
    (await ok('status', '--view', 'attention', '--json')).workItems.map((p: { id: string }) =>
      p.id
    ),
  ).toEqual(['01'])
  expect((await run('status', '--view', 'attention')).stdout).toContain(
    'completed&#58; changes-requested',
  )
})

test('a revised diff requires a fresh review and records replacement in history', async () => {
  const { root, run, ok } = await reviewSession()
  const first = (await ok('review-set', '01', openReview())).workItems[0].review.handoffId
  await ok('review-complete', '01', outcome(first))
  const revised = `${'a'.repeat(40)}..${'c'.repeat(40)}`
  expect(
    (await ok('review-set', '01', openReview(revised, '/tmp/new.json'))).workItems[0]
      .status,
  ).toBe('waiting')
  expect((await run('review-complete', '01', outcome(first))).exitCode).not.toBe(0)
  expect(
    (await run('review-set', '01', openReview('main', '/tmp/new.json'))).exitCode,
  ).not.toBe(0)
  expect((await ok('status', '--view', 'attention', '--json')).workItems[0].review.revision).toBe(
    revised,
  )
  const events = readFileSync(join(root, 'session-tracker/review/events.jsonl'), 'utf8').trim()
    .split('\n').map(line => JSON.parse(line))
  const replacement = events.filter(event =>
    event.type === 'review-set' && event.affectedId === '01'
  ).at(-1)
  expect(JSON.parse(replacement.transition.from)).toMatchObject({ revision, outcome: 'approved' })
  expect(JSON.parse(replacement.transition.to)).toMatchObject({ revision: revised, state: 'open' })
})

test('two reviews on the same branch reject swapped handoffs and retain independent outcomes and revisions', async () => {
  const { run, ok } = await reviewSession()
  const secondRevision = `${'b'.repeat(40)}..${'c'.repeat(40)}`
  const secondPath = '/tmp/two.json'
  const first = (await ok('review-set', '01', openReview())).workItems[0].review.handoffId
  const second =
    (await ok('review-set', '02', openReview(secondRevision, secondPath))).workItems[1].review
      .handoffId
  expect(first).not.toBe(second)

  // Keep each workItem's revision and viewer correct so only the handoff is swapped.
  expect((await run('review-complete', '01', outcome(second))).exitCode).not.toBe(0)
  expect(
    (await run('review-complete', '02', {
      handoffId: first,
      revision: secondRevision,
      lumiere: viewer(secondRevision, secondPath),
      outcome: 'approved',
      next: 'Follow up',
    })).exitCode,
  ).not.toBe(0)
  expect((await ok('show')).workItems).toMatchObject([
    { id: '01', review: { state: 'open', handoffId: first, revision } },
    { id: '02', review: { state: 'open', handoffId: second, revision: secondRevision } },
  ])

  await ok('review-complete', '01', outcome(first))
  await ok('review-complete', '02', {
    handoffId: second,
    revision: secondRevision,
    lumiere: viewer(secondRevision, secondPath),
    outcome: 'changes-requested',
    next: 'Fix findings',
  })
  expect((await ok('show')).workItems).toMatchObject([
    {
      id: '01',
      status: 'done',
      review: {
        state: 'completed',
        outcome: 'approved',
        handoffId: first,
        revision,
        worktree: '/tmp/worktree',
        branch: 'feature',
      },
    },
    {
      id: '02',
      status: 'ready',
      review: {
        state: 'completed',
        outcome: 'changes-requested',
        handoffId: second,
        revision: secondRevision,
        worktree: '/tmp/worktree',
        branch: 'feature',
      },
    },
  ])
})

/* Execute the JSON example printed by the command, rather than a separate fixture. */
async function runHelpExample(
  command: string,
  run: (...args: string[]) => ReturnType<typeof runProgram>,
) {
  const help = await runProgram([command, '--help'], { PI_SESSION_ID: '' })
  expect(help.exitCode).toBe(0)
  const example = help.stdout.match(/Example: session-tracker (\S+)(?: (\S+))? '([^']+)'/)
  expect(example).not.toBeNull()
  const args = [example![1]!, ...(example![2] ? [example![2]] : []), example![3]!]
  return { help: help.stdout, result: await run(...args) }
}

test('thread-create help distinguishes required fields and its example creates a thread', async () => {
  const { run } = createTestTracker()
  await run('init')
  const { help, result } = await runHelpExample('thread-create', run)
  expect(help).toContain('JSON required: title, parent')
  expect(help).not.toContain('raisedDuring')
  expect(result.exitCode).toBe(0)
})

test('thread-update help excludes id and its example updates a thread', async () => {
  const { run, json } = createTestTracker()
  await json('init')
  await json('thread-create', { parent: null, id: '01', title: 'Work', status: 'active' })
  const { help, result } = await runHelpExample('thread-update', run)
  expect(help).toContain('ID cannot be updated')
  expect(help).toContain('Fields that cannot be unset: title, status')
  expect(help).toContain(
    'Fields that can be unset with null: parent, dependsOn, source, statusNote, next, references',
  )
  expect(JSON.parse(result.stdout).threads[0].status).toBe('parked')
  expect((await run('thread-update', '01', { next: null })).exitCode).toBe(0)
  expect((await run('thread-update', '01', { status: null })).exitCode).not.toBe(0)
})

test('work-item-create help requires a thread and its example creates a workItem', async () => {
  const { run, json } = createTestTracker()
  await json('init')
  await json('thread-create', { parent: null, id: '01', title: 'Work', status: 'active' })
  const { help, result } = await runHelpExample('work-item-create', run)
  expect(help).toContain('JSON required: id, title, thread, status')
  expect(help).toContain('Review handoffs must be changed with review-set or review-complete')
  expect(JSON.parse(result.stdout).workItems[0].status).toBe('ready')
})

test('work-item-update help lists current statuses and its example works', async () => {
  const { run, json } = createTestTracker()
  await json('init')
  await json('thread-create', { parent: null, id: '01', title: 'Work', status: 'active' })
  await json('work-item-create', { id: '02', title: 'WorkItem', thread: '01', status: 'ready' })
  const { help, result } = await runHelpExample('work-item-update', run)
  expect(help).toContain(
    'ready, active, waiting, blocked, parked, done',
  )
  expect(help).toContain('reviewMode: agent, human')
  expect(help).toContain('Fields that cannot be unset: title, thread, status')
  expect(help).toContain('reviewMode, standalone, companions')
  expect(help).not.toContain('in-progress')
  expect(help).toContain('ID cannot be updated')
  expect(JSON.parse(result.stdout).workItems[0].status).toBe('active')
})

test('review-set help distinguishes blocked and open payloads and its example records a blocker', async () => {
  const { run, json } = createTestTracker()
  await json('init')
  await json('thread-create', { parent: null, id: '01', title: 'Work', status: 'active' })
  await json('work-item-create', { id: '02', title: 'WorkItem', thread: '01', status: 'ready' })
  const { help, result } = await runHelpExample('review-set', run)
  expect(help).toContain('optional revision, window, humanAction')
  expect(help).not.toContain('Tuicr')
  expect(help).toContain(
    'JSON for open Lumiere: required state, worktree, branch, revision, window, lumiere, checks, next; no optional fields.',
  )
  expect(JSON.parse(result.stdout).workItems[0].review.state).toBe('blocked')
})

test('review-complete help describes matching identity and its example records an outcome', async () => {
  const { run, json } = createTestTracker()
  await json('init')
  await json('thread-create', { parent: null, id: '01', title: 'Work', status: 'active' })
  await json('work-item-create', { id: '02', title: 'WorkItem', thread: '01', status: 'ready' })
  const opened = await json('review-set', '02', {
    state: 'open',
    worktree: '/tmp/worktree',
    branch: 'feature',
    revision: `${'b'.repeat(40)}..${'a'.repeat(40)}`,
    window: 'review',
    lumiere: { target: `commit:${'a'.repeat(40)}`, windowId: '@1', paneId: '%2' },
    checks: 'passed',
    next: 'Wait',
  })
  const handoffId = opened.workItems[0].review.handoffId
  const { help, result } = await runHelpExample(
    'review-complete',
    (...args) =>
      run(...args.map(arg => arg.replace('123e4567-e89b-42d3-a456-426614174000', handoffId))),
  )
  expect(help).not.toContain('Tuicr')
  expect(help).toContain(
    'JSON for completing Lumiere: required handoffId, revision, lumiere, outcome, next; no optional fields.',
  )
  expect(help).toContain('must match the open review')
  expect(help).toContain('outcome: approved, changes-requested, commented')
  expect(JSON.parse(result.stdout).workItems[0].review.outcome).toBe('approved')
})

test('thread placement is mandatory and generated IDs avoid workItems and existing threads', async () => {
  const { json, run } = createTestTracker()
  await json('init')
  await json('thread-create', { id: 't2', title: 'Root', parent: null })
  await json('work-item-create', { id: 't3', title: 'Change', thread: 't2', status: 'ready' })
  const before = await json('show')
  for (
    const data of [
      { id: 'a', title: 'A', status: 'active' },
      { title: 'B', parent: 'missing' },
      { title: 'C', parent: null, raisedDuring: 't2' },
    ]
  ) expect((await run('thread-create', data)).exitCode).not.toBe(0)
  expect((await run('thread-update', 't2', { raisedDuring: null })).exitCode).not.toBe(0)
  expect(await json('show')).toEqual(before)
  const { threads } = await json('thread-create', { title: 'Child', parent: 't2' })
  expect(threads[1]).toMatchObject({
    id: expect.any(String),
    title: 'Child',
    parent: 't2',
    status: 'ready',
  })
  expect(['t2', 't3']).not.toContain(threads[1].id)
  expect((await run('thread-update', 't2', { parent: threads[1].id })).exitCode).not.toBe(0)
})

test('legacy review inputs are rejected without changing snapshot or history', async () => {
  const { root, run, ok } = await reviewSession()
  const dir = join(root, 'session-tracker/review')
  const snapshotPath = join(dir, 'snapshot.json')
  const eventsPath = join(dir, 'events.jsonl')
  const before = [readFileSync(snapshotPath, 'utf8'), readFileSync(eventsPath, 'utf8')]
  const legacy = { ...openReview(), tuicrPath: '/tmp/review.json' }
  const { lumiere: _lumiere, ...onlyLegacy } = legacy
  for (const data of [legacy, onlyLegacy]) {
    expect((await run('review-set', '01', data)).exitCode).not.toBe(0)
  }
  expect([readFileSync(snapshotPath, 'utf8'), readFileSync(eventsPath, 'utf8')]).toEqual(before)
  const opened = (await ok('review-set', '01', openReview())).workItems[0].review
  const after = [readFileSync(snapshotPath, 'utf8'), readFileSync(eventsPath, 'utf8')]
  const completion = outcome(opened.handoffId)
  const { lumiere: _viewer, ...legacyCompletion } = completion
  for (
    const data of [{ ...completion, tuicrPath: '/tmp/review.json' }, {
      ...legacyCompletion,
      tuicrPath: '/tmp/review.json',
    }]
  ) {
    expect((await run('review-complete', '01', data)).exitCode).not.toBe(0)
  }
  expect([readFileSync(snapshotPath, 'utf8'), readFileSync(eventsPath, 'utf8')]).toEqual(after)
})

test('guidance extends an existing v2 session without changing its task state and records transitions', async () => {
  const { root, json, run } = createTestTracker()
  await json('init')
  await json('thread-create', { id: 't', title: 'Work', parent: null })
  await json('focus', 't')
  const before = await json('show')
  expect(before.guidance).toBeUndefined()
  expect(await json('guidance-list')).toEqual([])
  await json('guidance-add', { text: 'Check context', scope: 'session' }, '--reason', 'Agreed')
  await json('guidance-review', 'g1')
  const after = await json('show')
  expect(after.focus).toBe(before.focus)
  expect(after.threads).toEqual(before.threads)
  expect(after.workItems).toEqual(before.workItems)
  expect(after.guidance).toEqual([{
    id: 'g1',
    text: 'Check context',
    scope: 'session',
    status: 'active',
    reviewed: true,
  }])
  const path = join(root, 'session-tracker/s')
  const history = readFileSync(join(path, 'events.jsonl'), 'utf8').trim().split('\n').map(line =>
    JSON.parse(line)
  )
  expect(history.slice(-2)).toMatchObject([{
    type: 'guidance-add',
    affectedId: 'g1',
    reason: 'Agreed',
  }, { type: 'guidance-review', affectedId: 'g1' }])
  const snapshotBytes = readFileSync(join(path, 'snapshot.json'), 'utf8')
  const eventsBytes = readFileSync(join(path, 'events.jsonl'), 'utf8')
  expect((await run('guidance-update', 'g1', { reviewed: false })).exitCode).not.toBe(0)
  expect(readFileSync(join(path, 'snapshot.json'), 'utf8')).toBe(snapshotBytes)
  expect(readFileSync(join(path, 'events.jsonl'), 'utf8')).toBe(eventsBytes)
})
