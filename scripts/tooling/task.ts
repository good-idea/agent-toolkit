import { createTask as createTaskWithAdapter } from '../../packages/pi-cli/task/src/app.js'
import { nodeTaskAdapter } from '../../packages/pi-cli/task/src/node-adapter.js'
import type { CreateTaskInput, TaskTreeNode } from '../../packages/pi-cli/task/src/ports.js'
import type { TaskFrontmatter } from '../../packages/pi-cli/task/src/shared.js'
import type { TaskScope } from './task-scopes.generated.js'

export type { TaskScope } from './task-scopes.generated.js'
export type ProjectTaskInput = CreateTaskInput<TaskScope>
export type ProjectTaskTreeNode = TaskTreeNode<TaskScope>
export type ProjectTaskFrontmatter = TaskFrontmatter<TaskScope>

/** Creates a task in the current working directory, with runtime scope validation. */
export function createTask(input: ProjectTaskInput) {
  return createTaskWithAdapter(nodeTaskAdapter, input)
}
