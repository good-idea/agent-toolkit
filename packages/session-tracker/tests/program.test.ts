import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { runProgram, type TrackerCommand } from '../src/program.js'

const dirs: string[] = []
afterEach(async () => {
  await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

/* Create a private agent directory for session identity validation. */
async function env() {
  const dir = await mkdtemp(join(tmpdir(), 'tracker-program-'))
  dirs.push(dir)
  return { PI_SESSION_ID: 'session_01', PI_CODING_AGENT_DIR: dir }
}

describe('program adapter', () => {
  it('prints generated help without a session or handler invocation', async () => {
    const result = await runProgram(['--help'], {}, () => {
      throw new Error('called')
    })
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('thread-create')
    expect(result.stdout).toContain('actionable')
    expect(result.stdout).toContain('Examples:')
  })
  it('forwards parsed commands, metadata, and resolved identity without mutating state', async () => {
    const environment = await env()
    let received: TrackerCommand | undefined
    const result = await runProgram(
      [
        '--reason',
        'because',
        'thread-create',
        '{"parent":null,"id":"01","title":"Work","status":"active"}',
        '--reference',
        'notes.md',
      ],
      environment,
      (command, session) => {
        received = command
        expect(session).toEqual({
          root: join(environment.PI_CODING_AGENT_DIR, 'session-tracker'),
          sessionId: 'session_01',
        })
        return 'output\n'
      },
    )
    expect(result).toEqual({ stdout: 'output\n', stderr: '', exitCode: 0 })
    expect(received).toEqual({
      type: 'thread-create',
      id: '01',
      data: { parent: null, id: '01', title: 'Work', status: 'active' },
      reason: 'because',
      reference: 'notes.md',
    })
  })
  it.each([
    ['status', '--json', '--json'],
    ['status', '--view', 'batch'],
    ['batch-authorize', '01'],
    ['batch-clear', '01'],
    ['--reason', 'a', 'focus', '01', '--reason', 'b'],
    ['--view', 'full', 'status', '--view', 'batch'],
    ['focus', '01', '--wat'],
    ['focus', '01', '--reason'],
    ['status', '--view', 'full', '--view', 'batch'],
    ['show', '--reason', 'x'],
    ['work-item-create', '[]'],
    ['focus', '01', 'extra'],
  ])('rejects malformed invocation %j without calling the handler', async (...argv) => {
    const result = await runProgram(argv, await env(), () => {
      throw new Error('handler called')
    })
    expect(result.exitCode).toBe(1)
    expect(result.stderr).not.toContain('handler called')
  })
  it('persists mutations through the default handler and reports them', async () => {
    const environment = await env()
    expect((await runProgram(['init', '--reason', 'start'], environment)).exitCode).toBe(0)
    expect(
      (await runProgram(
        ['thread-create', '{"parent":null,"id":"01","title":"Work","status":"active"}'],
        environment,
      )).exitCode,
    ).toBe(0)
    const update = await runProgram(['thread-update', '01', '{"id":"02"}'], environment)
    expect(update.exitCode).toBe(1)
    const show = await runProgram(['show'], environment)
    expect(JSON.parse(show.stdout).threads).toEqual([{ id: '01', title: 'Work', status: 'active' }])
    const report = await runProgram(['status', '--view', 'full', '--json'], environment)
    expect(JSON.parse(report.stdout).threads[0].id).toBe('01')
  })
  it('accepts interspersed options while forwarding a status query', async () => {
    const result = await runProgram(
      ['--view', 'attention', 'status', '--json'],
      await env(),
      command => JSON.stringify(command),
    )
    expect(JSON.parse(result.stdout)).toEqual({ type: 'status', view: 'attention', json: true })
  })
  it('rejects invalid session identity and relative storage paths', async () => {
    for (
      const environment of [{ PI_SESSION_ID: '../other' }, {
        PI_SESSION_ID: 'ok',
        PI_CODING_AGENT_DIR: 'relative',
      }]
    ) {
      const result = await runProgram(['show'], environment, () => 'unreachable')
      expect(result.exitCode).toBe(1)
    }
  })
})
