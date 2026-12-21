import type {
  ExtensionAPI,
  ExtensionCommandContext,
  ExtensionContext,
} from '@earendil-works/pi-coding-agent'
import { SessionManager } from '@earendil-works/pi-coding-agent'
import { describe, expect, it } from 'vitest'
import sessionInfo from '../../session-info/extensions/index.js'

// Capture registrations at the extension boundary; persistence/branching is real.
function setup() {
  // biome-ignore lint/suspicious/noExplicitAny: capture a generic SDK registration at the test boundary.
  let tool: any
  // biome-ignore lint/suspicious/noExplicitAny: capture a generic SDK registration at the test boundary.
  let command: any
  sessionInfo({
    registerTool(definition: unknown) {
      tool = definition
    },
    registerCommand(_name: string, definition: unknown) {
      command = definition
    },
  } as ExtensionAPI)
  const manager = SessionManager.inMemory()
  const notifications: string[] = []
  const ctx = {
    sessionManager: manager,
    model: undefined,
    ui: {
      notify(text: string) {
        notifications.push(text)
      },
    },
  } as unknown as ExtensionContext
  return {
    manager,
    notifications,
    inspect: (scope: 'branch' | 'all' = 'branch') =>
      tool.execute('test', { scope }, undefined, undefined, ctx),
    command: (scope = '') => command.handler(scope, ctx as ExtensionCommandContext),
  }
}

describe('session-info tag reporting', () => {
  it('reports latest whole-session tags from another branch in both interfaces and scopes', async () => {
    const { manager, inspect, command, notifications } = setup()
    manager.appendCustomEntry('agent-toolkit.session-tags', {
      version: 1,
      tags: ['old'],
    })
    const root = manager.getLeafId()!
    manager.appendCustomEntry('agent-toolkit.session-tags', {
      version: 1,
      tags: ['project', 'task with spaces, and commas'],
    })
    manager.branch(root)

    for (const scope of ['branch', 'all'] as const) {
      const result = await inspect(scope)
      expect(result.details.tags).toEqual([
        'project',
        'task with spaces, and commas',
      ])
      expect(result.content[0].text).toContain('project')
      expect(result.content[0].text).toContain('task with spaces, and commas')
      await command(scope)
      expect(notifications.at(-1)).toBe(result.content[0].text)
    }
  })

  it('omits tags when no tagging snapshot exists', async () => {
    const { manager, inspect, command, notifications } = setup()
    manager.appendCustomEntry('unrelated', { version: 1, tags: ['wrong'] })
    const result = await inspect()
    expect(result.details).not.toHaveProperty('tags')
    expect(result.content[0].text).not.toContain('Tags:')
    await command()
    expect(notifications[0]).toBe(result.content[0].text)
  })

  it('reports an intentional empty list without resurrecting older tags', async () => {
    const { manager, inspect } = setup()
    manager.appendCustomEntry('agent-toolkit.session-tags', {
      version: 1,
      tags: ['removed'],
    })
    manager.appendCustomEntry('agent-toolkit.session-tags', {
      version: 1,
      tags: [],
    })
    const result = await inspect()
    expect(result.details.tags).toEqual([])
    expect(result.content[0].text).toContain('Tags: []')
    expect(result.content[0].text).not.toContain('removed')
  })

  it('reports malformed latest metadata without leaking payloads or older tags', async () => {
    const { manager, inspect, command, notifications } = setup()
    manager.appendCustomEntry('agent-toolkit.session-tags', {
      version: 1,
      tags: ['stale'],
    })
    manager.appendCustomEntry('agent-toolkit.session-tags', {
      version: 2,
      tags: ['secret-canary'],
    })
    const result = await inspect()
    expect(result.details).not.toHaveProperty('tags')
    expect(result.details.tagsError).toBeTruthy()
    expect(JSON.stringify(result)).not.toContain('stale')
    expect(JSON.stringify(result)).not.toContain('secret-canary')
    await command()
    expect(notifications[0]).toBe(result.content[0].text)
  })
})
