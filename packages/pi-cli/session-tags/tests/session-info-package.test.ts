import { discoverAndLoadExtensions, SessionManager } from '@earendil-works/pi-coding-agent'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, it } from 'vitest'

it(
  'loads packed session-info with only its installed dependency and reads saved tags',
  async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'session-info-package-'))
    try {
      for (const name of ['session-info', 'session-tags']) {
        execFileSync('pnpm', ['--filter', `@good-idea/${name}`, 'pack', '--pack-destination', root])
      }
      writeFileSync(path.join(root, 'package.json'), '{"private":true}\n')
      execFileSync('npm', [
        'install',
        '--offline',
        '--legacy-peer-deps',
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        path.join(root, 'good-idea-session-tags-0.1.0.tgz'),
        path.join(root, 'good-idea-session-info-0.1.0.tgz'),
      ], { cwd: root })
      const entry = path.join(root, 'node_modules/@good-idea/session-info/extensions/index.ts')
      const loaded = await discoverAndLoadExtensions([entry], root, root)
      expect(loaded.errors).toEqual([])
      expect(loaded.extensions).toHaveLength(1)
      const tool = loaded.extensions[0]!.tools.get('session_info')!.definition
      const manager = SessionManager.inMemory(root)
      manager.appendCustomEntry('agent-toolkit.session-tags', { version: 1, tags: ['isolated'] })
      const result = await tool.execute('test', {}, undefined, undefined, {
        sessionManager: manager,
        model: undefined,
      } as never)
      expect(result.details).toMatchObject({ tags: ['isolated'] })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  },
  30000,
)
