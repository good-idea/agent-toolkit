import {
  type AgentSession,
  createAgentSession,
  DefaultResourceLoader,
  type ExtensionAPI,
  ModelRuntime,
  SessionManager,
  SettingsManager,
} from '@earendil-works/pi-coding-agent'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import sessionTags from '../index.js'

const sessions: AgentSession[] = []
let root: string

afterEach(async () => {
  for (const session of sessions.splice(0)) {
    await session.extensionRunner.emit({
      type: 'session_shutdown',
      reason: 'quit',
    })
    session.dispose()
  }
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  if (root) await rm(root, { recursive: true, force: true })
})

it('binds real SDK children before turns, preserves SDK allowlists, and returns structured data through nested tool execution', async () => {
  root = await mkdtemp(join(tmpdir(), 'tags-sdk-'))
  vi.stubEnv('PI_CODING_AGENT_DIR', root)
  vi.stubEnv('PI_SESSION_TAGS', '')
  await writeFile(
    join(root, 'session-settings.json'),
    '{"allowUnattendedAdditions":true}',
  )
  await mkdir(join(root, '.pi'))
  await writeFile(join(root, '.pi/session-settings.json'), '{"tags":["sdk"]}')
  const modelRuntime = await ModelRuntime.create({
    authPath: join(root, 'auth.json'),
    modelsPath: null,
    modelsStorePath: join(root, 'models-store.json'),
    refreshOnCreate: false,
    allowModelNetwork: false,
  })
  async function create(tools: string[]) {
    let api!: ExtensionAPI
    const settingsManager = SettingsManager.inMemory()
    const loader = new DefaultResourceLoader({
      cwd: root,
      agentDir: root,
      settingsManager,
      noSkills: true,
      noPromptTemplates: true,
      noThemes: true,
      noContextFiles: true,
      extensionFactories: [
        (pi) => {
          api = pi
          sessionTags(pi)
        },
      ],
    })
    await loader.reload()
    const manager = SessionManager.inMemory(root)
    manager.appendMessage({
      role: 'assistant',
      api: 'anthropic-messages',
      provider: 'anthropic',
      model: 'test',
      timestamp: 1,
      stopReason: 'toolUse',
      content: [
        { type: 'toolCall', id: 'outer', name: 'codemode', arguments: {} },
      ],
      usage: {
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        totalTokens: 0,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
      },
    })
    const { session } = await createAgentSession({
      cwd: root,
      agentDir: root,
      modelRuntime,
      settingsManager,
      sessionManager: manager,
      resourceLoader: loader,
      tools,
    })
    sessions.push(session)
    return { session, manager, api }
  }
  const parent = await create(['session_tags'])
  await parent.session.bindExtensions({ mode: 'print' })
  const context = parent.session.extensionRunner.createToolContext(
    'outer',
    undefined,
  )
  expect(context.hasUI).toBe(false)
  const added = await context.executeTool('session_tags', {
    action: 'add',
    tags: ['parent-added'],
  })
  expect(added, JSON.stringify(added)).toMatchObject({ isError: false })
  expect(added.result?.structuredContent).toMatchObject({
    tags: ['sdk', 'parent-added'],
  })
  const stderr = vi.spyOn(console, 'error').mockImplementation(() => {})
  const child = await create([
    'read',
    'bash',
    'edit',
    'write',
    'grep',
    'find',
    'ls',
  ]) // Installed default general-purpose allowlist.
  parent.api.events.emit('subagents:child:session-created', {
    sessionId: child.manager.getSessionId(),
    parentSessionId: parent.manager.getSessionId(),
  })
  await child.session.bindExtensions({ mode: 'print' })
  parent.api.events.emit('subagents:child:bound', {
    sessionId: child.manager.getSessionId(),
    parentSessionId: parent.manager.getSessionId(),
  })
  expect(
    child.manager
      .getEntries()
      .filter((entry) => entry.type === 'custom')
      .map((entry) => entry.data),
  ).toEqual([{ version: 1, tags: ['sdk', 'parent-added'] }])
  expect(child.session.getActiveToolNames()).not.toContain('session_tags')
  expect(child.session.getCallableToolNames()).not.toContain('session_tags')
  expect(stderr.mock.calls.flat().join(' ')).toContain('tool is unavailable')
  const permitted = await create(['session_tags'])
  parent.api.events.emit('subagents:child:session-created', {
    sessionId: permitted.manager.getSessionId(),
    parentSessionId: parent.manager.getSessionId(),
  })
  await permitted.session.bindExtensions({ mode: 'print' })
  const permittedContext = permitted.session.extensionRunner.createToolContext(
    'outer',
    undefined,
  )
  const result = await permittedContext.executeTool('session_tags', {
    action: 'inspect',
  })
  expect(result.isError).toBe(false)
  expect(result.result?.structuredContent).toMatchObject({
    tags: ['sdk', 'parent-added'],
  })
})
