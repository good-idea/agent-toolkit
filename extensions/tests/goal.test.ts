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
import { expect, it } from 'vitest'

it('does not spend the leftover check-in budget on the next prompt after an abort', async () => {
  const root = await mkdtemp(join(tmpdir(), 'goal-test-'))
  try {
    const path = fileURLToPath(new URL('../goal.ts', import.meta.url))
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
    const command = runner.getCommand('goal')!
    await command.handler('start 2', runner.createCommandContext())

    const complete = () =>
      runner.emitBoundary({ type: 'agent_before_settle', outcome: 'completed' }, (entries) => ({
        contextEntries: [],
        contextMessages: [],
        llmMessages: [],
        pendingMessages: [],
        canContinue: entries.length > 0,
      }))
    const first = await complete()
    expect(first.continue).toBe(true)
    expect(first.entries).toMatchObject([{ type: 'custom_message', customType: 'goal-check-in' }])

    // An aborted continuation settles without another pre-settlement event.
    await runner.emit({ type: 'agent_settled' })

    expect(await complete()).toMatchObject({ entries: [], continue: false })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
