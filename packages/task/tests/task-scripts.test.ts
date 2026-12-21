import { describe, expect, it, vi } from 'vitest'
import { createTask, listTaskLines, validateDocuments } from '../src/app.js'
import { nodeTaskAdapter } from '../src/node-adapter.js'
import { parseFrontmatter, taskScriptArgs } from '../src/shared.js'
import { createInMemoryTaskAdapter } from './test-utils.js'

describe('task scripts', () => {
  it("accepts pnpm's forwarded argument separator", () => {
    const originalArgv = process.argv
    process.argv = ['node', 'script', '--', '001', '--estimate=8']

    try {
      expect(taskScriptArgs()).toEqual(['001', '--estimate=8'])
    } finally {
      process.argv = originalArgv
    }
  })

  it.each([
    { directories: [], expected: '001' },
    {
      directories: [
        'docs/tasks/009-last',
        'docs/tasks/002-first',
        'docs/tasks/005-middle',
      ],
      expected: '010',
    },
    {
      directories: ['docs/tasks/001-first', 'docs/tasks/003-third'],
      expected: '004',
    },
  ])(
    'allocates $expected after the highest existing task id',
    ({ directories, expected }) => {
      expect(nodeTaskAdapter.allocateTaskId(directories)).toBe(expected)
    },
  )

  it('creates a task with generated metadata and the current date, not template defaults', async () => {
    const { adapter, state } = createInMemoryTaskAdapter({
      now: '2027-09-13',
      taskDirectories: ['docs/tasks/009-existing-task'],
    })
    const allocateTaskId = vi.spyOn(adapter, 'allocateTaskId')

    const result = await createTask(adapter, {
      title: 'Write task script tests',
      type: 'docs',
      status: 'completed',
    })

    expect(allocateTaskId).toHaveBeenCalledExactlyOnceWith([
      'docs/tasks/009-existing-task',
    ])
    expect(result).toEqual({
      taskId: '042',
      taskDirectoryName: '042-write-task-script-tests',
      taskFilePath: 'docs/tasks/042-write-task-script-tests/TASK.md',
    })
    expect(state.writes).toHaveLength(1)
    expect(state.writes[0]).toMatchObject({
      taskDirectoryName: '042-write-task-script-tests',
      taskFilePath: 'docs/tasks/042-write-task-script-tests/TASK.md',
    })
    const { frontmatter, body } = parseFrontmatter(state.writes[0]!.markdown)
    expect(frontmatter).toEqual({
      id: '042',
      title: 'Write task script tests',
      slug: 'write-task-script-tests',
      type: 'docs',
      status: 'completed',
      estimate: null,
      milestone: null,
      scope: null,
      created: '2027-09-13',
      updated: '2027-09-13',
    })
    expect(body.trimStart().split('\n')[0]).toBe('# Write task script tests')
  })

  it('preserves template guidance when generating a task', async () => {
    const { adapter, state } = createInMemoryTaskAdapter({
      template: `---
id: '000'
title: '[Task Title]'
slug: 'template'
type: 'feature'
status: 'open'
estimate: null
milestone: null
created: '2026-04-22'
updated: '2026-04-22'
---

# [Task Title]

<!-- Template-only guidance -->

## Subtasks

Create files in \`./subtasks/\` only when needed.

- [ ] Placeholder [subtask](./subtasks/001-placeholder/SUBTASK.md)
`,
    })

    await createTask(adapter, { title: 'Generated task' })

    expect(state.writes[0]?.markdown).toContain(
      '<!-- Template-only guidance -->',
    )
    expect(state.writes[0]?.markdown).not.toContain(
      './subtasks/001-placeholder/SUBTASK.md',
    )
  })

  it('accepts numeric estimates and subtasks but reports invalid task fields', async () => {
    const { adapter } = createInMemoryTaskAdapter({
      documents: [
        {
          kind: 'task',
          path: 'docs/tasks/001-valid-task/TASK.md',
          frontmatter: {
            id: '001',
            title: 'Valid task',
            slug: 'valid-task',
            type: 'docs',
            status: 'open',
            estimate: 3,
            created: '2026-04-22',
            updated: '2026-04-22',
          },
          body: '# Valid task',
        },
        {
          kind: 'subtask',
          path: 'docs/tasks/001-valid-task/subtasks/001-child/SUBTASK.md',
          frontmatter: {
            id: '001',
            title: 'Child',
            type: 'docs',
            status: 'open',
          },
          body: '# Child',
        },
        {
          kind: 'task',
          path: 'docs/tasks/002-invalid-task/TASK.md',
          frontmatter: {
            id: '002',
            title: 'Broken task',
            slug: 'invalid-task',
            type: 'invalid-type',
            status: 'open',
            estimate: 3,
            created: '2026-04-22',
            updated: '2026-04-22',
          },
          body: '# Broken task',
        },
      ],
    })

    expect(
      await validateDocuments(adapter, ['docs/tasks/001-valid-task']),
    ).toEqual({
      ok: true,
      errors: [],
    })
    const result = await validateDocuments(adapter, [])

    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toContain(
      'docs/tasks/002-invalid-task/TASK.md',
    )
    expect(result.errors).toHaveLength(1)
    expect(result.errors.join('\n')).toContain('type')
  })

  it.each([
    { id: '001', slug: 'wrong-slug' },
    { id: '002', slug: 'valid-task' },
  ])('rejects path mismatches: $id / $slug', async ({ id, slug }) => {
    const { adapter } = createInMemoryTaskAdapter({
      documents: [
        {
          kind: 'task',
          path: 'docs/tasks/001-valid-task/TASK.md',
          frontmatter: {
            id,
            title: 'Valid task',
            slug,
            type: 'docs',
            status: 'open',
            estimate: 3,
            created: '2026-04-22',
            updated: '2026-04-22',
          },
          body: '# Valid task',
        },
      ],
    })

    const result = await validateDocuments(adapter, [])

    expect(result.ok).toBe(false)
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toContain('docs/tasks/001-valid-task/TASK.md')
  })

  it('rejects duplicate task ids even when both documents match their paths', async () => {
    const { adapter } = createInMemoryTaskAdapter({
      documents: ['first', 'second'].map((slug) => ({
        kind: 'task',
        path: `docs/tasks/001-${slug}/TASK.md`,
        frontmatter: {
          id: '001',
          title: 'Task',
          slug,
          type: 'docs',
          status: 'open',
          estimate: 3,
          created: '2026-04-22',
          updated: '2026-04-22',
        },
        body: '# Task',
      })),
    })

    const result = await validateDocuments(adapter, [])

    expect(result.ok).toBe(false)
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toContain('docs/tasks/001-first/TASK.md')
    expect(result.errors[0]).toContain('docs/tasks/001-second/TASK.md')
  })

  it('accepts null task estimates', async () => {
    const { adapter } = createInMemoryTaskAdapter({
      documents: [
        {
          kind: 'task',
          path: 'docs/tasks/001-unestimated-task/TASK.md',
          frontmatter: {
            id: '001',
            title: 'Unestimated task',
            slug: 'unestimated-task',
            type: 'docs',
            status: 'open',
            estimate: null,
            created: '2026-04-22',
            updated: '2026-04-22',
          },
          body: '# Unestimated task',
        },
      ],
    })

    const result = await validateDocuments(adapter, [])

    expect(result).toEqual({ ok: true, errors: [] })
  })

  it('rejects non-Fibonacci task estimates', async () => {
    const { adapter } = createInMemoryTaskAdapter({
      documents: [
        {
          kind: 'task',
          path: 'docs/tasks/001-invalid-estimate/TASK.md',
          frontmatter: {
            id: '001',
            title: 'Invalid estimate',
            slug: 'invalid-estimate',
            type: 'docs',
            status: 'open',
            estimate: 4,
            created: '2026-04-22',
            updated: '2026-04-22',
          },
          body: '# Invalid estimate',
        },
      ],
    })

    const result = await validateDocuments(adapter, [])

    expect(result.ok).toBe(false)
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toContain('estimate')
  })

  it('requires subtask titles in frontmatter', async () => {
    const { adapter } = createInMemoryTaskAdapter({
      documents: [
        {
          kind: 'subtask',
          path: 'docs/tasks/001-valid-task/subtasks/001-missing-title/SUBTASK.md',
          frontmatter: {
            id: '001',
            type: 'docs',
            status: 'open',
          },
          body: '# Missing title',
        },
      ],
    })

    const result = await validateDocuments(adapter, [])

    expect(result.ok).toBe(false)
    expect(result.errors.join('\n')).toContain(
      'docs/tasks/001-valid-task/subtasks/001-missing-title/SUBTASK.md',
    )
    expect(result.errors.join('\n')).toContain('title')
  })

  it('lists nested tasks and filters by status', async () => {
    const { adapter } = createInMemoryTaskAdapter({
      taskTree: [
        {
          id: '001',
          title: 'Open parent',
          status: 'open',
          children: [
            {
              id: '001-001',
              title: 'Completed child',
              status: 'completed',
              children: [],
            },
            {
              id: '001-002',
              title: 'Nonmatching child',
              status: 'open',
              children: [],
            },
          ],
        },
        {
          id: '002',
          title: 'In-progress parent',
          status: 'in-progress',
          children: [],
        },
        {
          id: '003',
          title: 'Completed parent',
          status: 'completed',
          children: [],
        },
      ],
    })

    expect(await listTaskLines(adapter)).toBe(`- [ ] 001 Open parent
  - [x] 001-001 Completed child
  - [ ] 001-002 Nonmatching child
- [~] 002 In-progress parent
- [x] 003 Completed parent`)

    expect(await listTaskLines(adapter, new Set(['completed'])))
      .toBe(`- [ ] 001 Open parent
  - [x] 001-001 Completed child
- [x] 003 Completed parent`)
  })
})
