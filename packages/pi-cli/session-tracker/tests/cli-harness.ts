import { runProgram } from '@good-idea/session-tracker'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, onTestFinished } from 'vitest'

type Arg = string | object

export function createTestTracker(session = 's') {
  const root = mkdtempSync(join(tmpdir(), 'tracker-test-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true }))
  const env: NodeJS.ProcessEnv = {
    HOME: root,
    PATH: '',
    PI_CODING_AGENT_DIR: root,
    PI_SESSION_ID: session,
  }
  const run = (...args: Arg[]) =>
    runProgram(args.map(arg => typeof arg === 'string' ? arg : JSON.stringify(arg)), env)
  const json = async (...args: Arg[]) => {
    const result = await run(...args)
    expect(result.stderr).toBe('')
    expect(result.exitCode).toBe(0)
    return JSON.parse(result.stdout)
  }
  return { root, env, run, json }
}
