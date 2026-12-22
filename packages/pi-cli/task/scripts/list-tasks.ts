import { parseArgs } from 'node:util'
import { listTaskLines } from '../src/app.js'
import { nodeTaskAdapter } from '../src/node-adapter.js'
import { loadScopes } from '../src/scopes.js'
import { parseStatusFilter, taskScriptArgs } from '../src/shared.js'

const { values } = parseArgs({
  args: taskScriptArgs(),
  options: {
    status: { type: 'string' },
    scope: { type: 'string' },
  },
})

const statusFilter = parseStatusFilter(values.status)

async function main() {
  if (
    values.scope !== undefined && values.scope !== 'null' && !loadScopes().includes(values.scope)
  ) {
    throw new Error(`Unknown task scope: ${values.scope}`)
  }
  const scope = values.scope === 'null' ? null : values.scope
  const output = await listTaskLines(nodeTaskAdapter, statusFilter, scope)

  if (!output.trim()) {
    console.log('(no tasks found)')
    return
  }

  console.log(output)
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(`task:list failed: ${message}`)
  process.exitCode = 1
})
