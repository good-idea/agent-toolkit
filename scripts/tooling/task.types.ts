// Compile-time contract checks: these declarations are never executed.
import type { CreateTaskInput, TaskTreeNode } from '../../packages/pi-cli/task/src/ports.js'
import type { TaskFrontmatter } from '../../packages/pi-cli/task/src/shared.js'
import {
  createTask,
  type ProjectTaskFrontmatter,
  type ProjectTaskInput,
  type ProjectTaskTreeNode,
} from './task.js'

function checkScopeTypes(
  frontmatter: ProjectTaskFrontmatter,
  tree: ProjectTaskTreeNode,
  dynamicScope: string,
) {
  const valid: ProjectTaskInput = { title: 'Example', scope: 'repo' }
  const unscoped: ProjectTaskInput = { title: 'Example', scope: null }
  createTask(valid)
  createTask(unscoped)
  // @ts-expect-error unknown project scope must not be accepted by the entrypoint
  createTask({ title: 'Example', scope: 'not-a-capability' })
  // @ts-expect-error unvalidated dynamic strings are not project scopes
  const invalidInput: ProjectTaskInput = { title: 'Example', scope: dynamicScope }
  frontmatter.scope = 'task'
  frontmatter.scope = null
  // @ts-expect-error frontmatter must not accept an unknown scope
  frontmatter.scope = 'not-a-capability'
  tree.children[0].scope = 'repo'
  tree.children[0].scope = null
  // @ts-expect-error nested tree nodes must retain the project scope union
  tree.children[0].scope = 'not-a-capability'
  // Reusable package types remain usable for dynamic consuming projects.
  const dynamicInput: CreateTaskInput = { title: 'Example', scope: dynamicScope }
  const dynamicFrontmatter: TaskFrontmatter = { ...frontmatter, scope: dynamicScope }
  const dynamicTree: TaskTreeNode = { ...tree, scope: dynamicScope }
  return [invalidInput, dynamicInput, dynamicFrontmatter, dynamicTree]
}
void checkScopeTypes
