import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  mergeTags,
  normalizeTags,
  parseLiteralEnvTags,
  readDefaultTags,
  readPersonalPermissions,
} from '../src/config.js'

let cwd: string
beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'session-tags-'))
  await mkdir(join(cwd, '.pi'))
})
afterEach(async () => {
  vi.unstubAllEnvs()
  await rm(cwd, { recursive: true, force: true })
})

async function project(text: string) {
  await writeFile(join(cwd, '.pi', 'session-settings.json'), text)
}

describe('tag defaults', () => {
  it('normalizes edges and duplicates without interpreting tag conventions', () => {
    expect(
      normalizeTags([' a ', '', '  ', 'a', 'A', 'x__y', 'inner space']),
    ).toEqual(['a', 'A', 'x__y', 'inner space'])
    expect(mergeTags(['a', 'b'], [' b ', 'c'], ['a', 'd'])).toEqual([
      'a',
      'b',
      'c',
      'd',
    ])
  })

  it('merges four sources in order without exposing unrelated environment values', async () => {
    await project(
      JSON.stringify({
        tags: [' project ', 'shared'],
        allowUnattendedAdditions: true,
      }),
    )
    await writeFile(
      join(cwd, '.env'),
      'SECRET=secret-canary\nPI_SESSION_TAGS="local, shared"',
    )
    const env = {
      PI_SESSION_TAGS: ' process,shared ',
      SECRET: 'process-secret-canary',
    }
    expect(
      await readDefaultTags({ cwd, env, inheritedTags: ['parent', 'project'] }),
    ).toEqual(['project', 'shared', 'local', 'process', 'parent'])
    expect(env).toEqual({
      PI_SESSION_TAGS: ' process,shared ',
      SECRET: 'process-secret-canary',
    })
  })

  it('missing files contribute nothing and the old filename is not a source', async () => {
    await writeFile(join(cwd, '.pi', 'session-tags.json'), '{"tags":["old"]}')
    expect(await readDefaultTags({ cwd, env: {} })).toEqual([])
  })

  it.each([
    '{secret-canary',
    'null',
    '[]',
    '{"tags":"secret-canary"}',
    '{"tags":[1]}',
  ])(
    'rejects malformed project settings without parser or content disclosure: %s',
    async (text) => {
      await project(text)
      try {
        await readDefaultTags({ cwd, env: {} })
        throw new Error('expected rejection')
      } catch (error) {
        expect(error).toMatchObject({
          name: 'SessionTagsConfigError',
          source: 'project',
        })
        expect(String(error)).not.toContain('secret-canary')
        expect(String(error)).not.toContain(cwd)
      }
    },
  )

  it('sanitizes filesystem errors rather than exposing paths', async () => {
    await mkdir(join(cwd, '.pi', 'session-settings.json'))
    await expect(readDefaultTags({ cwd, env: {} })).rejects.toMatchObject({
      name: 'SessionTagsConfigError',
      source: 'project',
    })
    await readDefaultTags({ cwd, env: {} }).catch((error: unknown) => {
      expect(String(error)).not.toContain(cwd)
      expect(String(error)).not.toContain('EISDIR')
    })
  })
})

describe('literal dotenv parsing', () => {
  it.each([
    { text: 'PI_SESSION_TAGS=a, b ,a # comment', want: ['a', 'b'] },
    {
      text: ' export PI_SESSION_TAGS = " a, b " # comment\r\n',
      want: ['a', 'b'],
    },
    {
      text: "PI_SESSION_TAGS='a#part,$TOKEN,\\literal'",
      want: ['a#part', '$TOKEN', '\\literal'],
    },
    { text: 'PI_SESSION_TAGS=first\nPI_SESSION_TAGS=', want: [] },
    {
      text: '# PI_SESSION_TAGS=hidden\nPI_SESSION_TAGS_EXTRA=secret-canary\nBROKEN="',
      want: [],
    },
    {
      text: 'PI_SESSION_TAGS=$(touch /tmp/not-executed)',
      want: ['$(touch /tmp/not-executed)'],
    },
  ])('parses only supported literals: $text', ({ text, want }) => {
    expect(parseLiteralEnvTags(text)).toEqual(want)
  })

  it.each([
    'PI_SESSION_TAGS',
    'PI_SESSION_TAGS secret-canary',
    'PI_SESSION_TAGS="secret-canary',
    'PI_SESSION_TAGS="ok" secret-canary',
    'PI_SESSION_TAGS=bare"secret-canary',
    'PI_SESSION_TAGS="multi\nsecret-canary"',
  ])('rejects malformed target lines with no secret disclosure', (text) => {
    try {
      parseLiteralEnvTags(text)
      throw new Error('expected rejection')
    } catch (error) {
      expect(error).toMatchObject({
        name: 'SessionTagsConfigError',
        source: 'dotenv',
      })
      expect(String(error)).not.toContain('secret-canary')
    }
  })
})

describe('personal authorization', () => {
  it('defaults to confirmation and ignores project authorization', async () => {
    await project('{"tags":[],"allowUnattendedAdditions":true}')
    expect(await readPersonalPermissions({ agentDir: cwd })).toEqual({
      allowUnattendedAdditions: false,
    })
  })

  it('uses the selected personal agent directory but never personal tags as defaults', async () => {
    await writeFile(
      join(cwd, 'session-settings.json'),
      '{"tags":["personal"],"allowUnattendedAdditions":true}',
    )
    vi.stubEnv('PI_CODING_AGENT_DIR', cwd)
    expect(await readPersonalPermissions()).toEqual({
      allowUnattendedAdditions: true,
    })
    expect(
      await readDefaultTags({ cwd, env: { PI_CODING_AGENT_DIR: cwd } }),
    ).toEqual([])
    await writeFile(
      join(cwd, 'session-settings.json'),
      '{"allowUnattendedAdditions":false}',
    )
    expect(await readPersonalPermissions({ agentDir: cwd })).toEqual({
      allowUnattendedAdditions: false,
    })
  })

  it.each(['', '~/.pi/agent'])(
    'uses Pi directory resolution for %j, never cwd decoy permissions',
    async (override) => {
      const home = join(cwd, 'home')
      const personal = join(home, '.pi', 'agent')
      const decoy = join(cwd, '~', '.pi', 'agent')
      await mkdir(personal, { recursive: true })
      await mkdir(decoy, { recursive: true })
      await writeFile(
        join(personal, 'session-settings.json'),
        '{"allowUnattendedAdditions":false}',
      )
      await writeFile(
        join(decoy, 'session-settings.json'),
        '{"allowUnattendedAdditions":true}',
      )
      await writeFile(
        join(cwd, 'session-settings.json'),
        '{"allowUnattendedAdditions":true}',
      )
      // A real subprocess supplies an isolated cwd/HOME, without touching personal configuration
      // or faking filesystem path resolution (process.chdir is unavailable in Vitest workers).
      const script = `
   import { readPersonalPermissions } from ${
        JSON.stringify(new URL('../src/config.ts', import.meta.url).href)
      };
   import { getAgentDir } from ${
        JSON.stringify(import.meta.resolve('@earendil-works/pi-coding-agent'))
      };
   console.log(JSON.stringify({ directory: getAgentDir(), permissions: await readPersonalPermissions() }));
  `
      const run = () =>
        promisify(execFile)(
          process.execPath,
          [
            '--import',
            import.meta.resolve('tsx'),
            '--input-type=module',
            '-e',
            script,
          ],
          {
            cwd,
            env: { ...process.env, HOME: home, PI_CODING_AGENT_DIR: override },
          },
        )
      expect(JSON.parse((await run()).stdout)).toEqual({
        directory: personal,
        permissions: { allowUnattendedAdditions: false },
      })
      // Positive control: authorization must actually follow the resolved personal file.
      await writeFile(
        join(personal, 'session-settings.json'),
        '{"allowUnattendedAdditions":true}',
      )
      expect(JSON.parse((await run()).stdout)).toEqual({
        directory: personal,
        permissions: { allowUnattendedAdditions: true },
      })
    },
  )

  it.each([
    '{secret-canary',
    '[]',
    '{"allowUnattendedAdditions":"secret-canary"}',
    '{"allowUnattendedAdditions":null}',
  ])('does not authorize malformed personal settings', async (text) => {
    await writeFile(join(cwd, 'session-settings.json'), text)
    try {
      await readPersonalPermissions({ agentDir: cwd })
      throw new Error('expected rejection')
    } catch (error) {
      expect(error).toMatchObject({
        name: 'SessionTagsConfigError',
        source: 'personal',
      })
      expect(String(error)).not.toContain('secret-canary')
      expect(String(error)).not.toContain(cwd)
    }
  })
})
