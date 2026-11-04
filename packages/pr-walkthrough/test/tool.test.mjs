import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const tool = fileURLToPath(new URL('../skills/pr-walkthrough/tool.mjs', import.meta.url))
const data = {
  title: 'Example',
  views: [{
    id: 'flow',
    label: 'Flow',
    nodes: [{ id: 'a', title: 'Start', summary: 'Input' }, {
      id: 'b',
      title: 'End',
      summary: 'Output',
    }],
    edges: [{ source: 'a', target: 'b', label: 'sends' }],
    tour: [{ nodeId: 'a', body: 'Start here' }],
  }],
}
function fixture(value) {
  const dir = mkdtempSync(join(tmpdir(), 'walkthrough-'))
  const file = join(dir, 'data.json')
  writeFileSync(file, JSON.stringify(value))
  return { dir, file }
}
function run(...args) {
  return spawnSync(process.execPath, [tool, ...args], { encoding: 'utf8' })
}

test('generates offline HTML without interpreting hostile input as markup or script', () => {
  const input = structuredClone(data)
  input.title = '</script><script>alert(1)</script>'
  input.views[0].nodes[0].details = ['<img src=x onerror=alert(1)>']
  const { dir, file } = fixture(input), output = join(dir, 'out.html')
  assert.equal(run('generate', file, output).status, 0)
  const html = readFileSync(output, 'utf8')
  assert.ok(!html.includes('</script><script>alert(1)'))
  assert.ok(!html.includes('<img src=x'))
  assert.match(html, /\\u003cimg/)
  assert.equal(run('generate', file, output).status, 1)
})

test('rejects broken references and unsafe URLs before creating output', () => {
  const input = structuredClone(data)
  input.views[0].edges[0].target = 'missing'
  input.views[0].tour[0].nodeId = 'missing'
  input.views[0].nodes[0].links = [{ label: 'bad', url: 'javascript:alert(1)' }]
  const { dir, file } = fixture(input), result = run('generate', file, join(dir, 'out.html'))
  assert.equal(result.status, 1)
  assert.match(result.stderr, /invalid edge/)
  assert.match(result.stderr, /invalid tour/)
  assert.match(result.stderr, /safe http/)
})

test('produces GitHub file and side-specific line anchors from exact paths', () => {
  const result = execFileSync(process.execPath, [
    tool,
    'anchor',
    'https://github.com/o/r/pull/1',
    'abc',
    'R',
    '42',
  ], { encoding: 'utf8' }).trim()
  assert.equal(
    result,
    'https://github.com/o/r/pull/1/files#diff-ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015adR42',
  )
  assert.equal(run('anchor', 'https://github.com/o/r/pull/1', 'abc', 'L', '0').status, 1)
})

test('rejects non-string optional display fields before writing output', () => {
  for (
    const [scope, field] of [
      ['document', 'summary'],
      ['document', 'baseRef'],
      ['document', 'headRef'],
      ['view', 'summary'],
    ]
  ) {
    for (const value of [null, {}, ['unexpected'], 42]) {
      const input = structuredClone(data)
      ;(scope === 'document' ? input : input.views[0])[field] = value
      const { dir, file } = fixture(input)
      const output = join(dir, 'out.html')
      const result = run('generate', file, output)
      assert.equal(result.status, 1, `${scope}.${field} accepts ${JSON.stringify(value)}`)
      assert.match(result.stderr, /must be a string/)
      assert.throws(() => readFileSync(output), { code: 'ENOENT' })
    }
  }
})
