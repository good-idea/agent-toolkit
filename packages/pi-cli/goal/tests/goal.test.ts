import {
  discoverAndLoadExtensions,
  ExtensionRunner,
  ModelRegistry,
  ModelRuntime,
  SessionManager,
} from '@earendil-works/pi-coding-agent'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, it } from 'vitest'

const roots: string[] = []

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'goal-test-'))
  roots.push(root)
  const path = fileURLToPath(new URL('../extensions/index.ts', import.meta.url))
  const { extensions, runtime, errors } = await discoverAndLoadExtensions([path], root, root)
  expect(errors).toEqual([])
  const models = await ModelRuntime.create({
    authPath: join(root, 'auth.json'),
    modelsPath: null,
    modelsStorePath: join(root, 'models-store.json'),
    refreshOnCreate: false,
    allowModelNetwork: false,
  })
  const runner = new ExtensionRunner(
    extensions,
    runtime,
    root,
    SessionManager.inMemory(root),
    new ModelRegistry(models),
  )
  const footer = new Map<string, string>()
  const notifications: string[] = []
  runner.setUIContext({
    ...runner.getUIContext(),
    setStatus(key, text) {
      if (text === undefined) footer.delete(key)
      else footer.set(key, text)
    },
    notify(text) {
      notifications.push(text)
    },
  })
  const submitted: string[] = []
  runtime.sendUserMessage = content => {
    if (typeof content !== 'string') throw new Error('Expected a text goal')
    submitted.push(content)
  }

  return {
    command: (args: string) =>
      runner.getCommand('goal')!.handler(args, runner.createCommandContext()),
    prompt: (text: string) => runner.emitBeforeAgentStart(text, undefined, { cwd: root }),
    complete: () =>
      runner.emitBoundary({ type: 'agent_before_settle', outcome: 'completed' }, entries => ({
        contextEntries: [],
        contextMessages: [],
        llmMessages: [],
        pendingMessages: [],
        canContinue: entries.length > 0,
      })),
    settled: () => runner.emit({ type: 'agent_settled' }),
    stopTool: () =>
      runner.getToolDefinition('goal_stop')!.execute(
        'stop',
        {},
        undefined,
        undefined,
        runner.createToolContext('stop', undefined),
      ),
    footer,
    notifications,
    submitted,
  }
}

it('submits the inline goal as the task and includes its completion criterion in the check-in', async () => {
  const { command, prompt, complete, footer, submitted } = await setup()
  const goal = 'Fix CSV exports.\nDone when quoted fields round-trip.'
  await command(`start 1 ${goal}`)
  expect(submitted).toEqual([goal])
  await prompt(submitted[0]!)

  expect(await complete()).toMatchObject({
    continue: true,
    entries: [{
      type: 'custom_message',
      customType: 'goal-check-in',
      content: expect.stringContaining(goal),
    }],
  })
  expect(footer.has('goal')).toBe(false)
  expect(await complete()).toMatchObject({ entries: [], continue: false })
})

it('captures the first prompt, not later messages, and shows it in status', async () => {
  const { command, prompt, complete, footer, notifications, submitted } = await setup()
  await command('start 2')
  expect(submitted).toEqual([])
  expect(footer.get('goal')).toMatch(/waiting/i)
  expect(await complete()).toMatchObject({ entries: [], continue: false })

  const goal = 'Fix CSV exports.'
  await prompt(goal)
  await prompt('Focus on quoted fields first.')
  await command('status')
  expect(notifications.at(-1)).toContain(goal)
  const result = await complete()
  expect(result.entries).toMatchObject([{ content: expect.stringContaining(goal) }])
  expect(result.entries[0]).not.toMatchObject({
    content: expect.stringContaining('Focus on quoted fields first.'),
  })
})

it('clears the footer when stopped while waiting for a prompt', async () => {
  const { command, prompt, complete, footer } = await setup()
  await command('start 5')
  expect(footer.has('goal')).toBe(true)
  await command('stop')
  expect(footer.has('goal')).toBe(false)
  await prompt('A new unrelated task.')
  expect(await complete()).toMatchObject({ entries: [], continue: false })
})

it('clears the footer and suppresses check-ins when the agent calls goal_stop', async () => {
  const { command, prompt, complete, footer, stopTool } = await setup()
  await command('start 5')
  await prompt('Fix CSV exports.')
  expect(footer.has('goal')).toBe(true)
  await stopTool()
  expect(footer.has('goal')).toBe(false)
  expect(await complete()).toMatchObject({ entries: [], continue: false })
})

it('does not spend the leftover check-in budget on the next prompt after an abort', async () => {
  const { command, prompt, complete, footer, settled } = await setup()
  await command('start 2')
  await prompt('Fix CSV exports.')
  const first = await complete()
  expect(first.continue).toBe(true)
  expect(first.entries).toMatchObject([{ type: 'custom_message', customType: 'goal-check-in' }])

  // An aborted continuation settles without another pre-settlement event.
  await settled()

  expect(footer.has('goal')).toBe(false)
  await prompt('A new unrelated task.')
  expect(await complete()).toMatchObject({ entries: [], continue: false })
})
