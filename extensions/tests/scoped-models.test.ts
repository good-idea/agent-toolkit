import { describe, expect, it } from 'vitest'
import type {
	ExtensionAPI,
	ExtensionContext,
} from '@earendil-works/pi-coding-agent'
import listAvailableModels, {
	scopedModelIds,
} from '../list-available-models.js'
import subagentModelGuard from '../subagent-model-guard.js'

// Only the context surfaces used by these extensions are supplied.
function context(scoped: string[], available: string[]) {
	const model = (id: string) => {
		const slash = id.indexOf('/')
		return { provider: id.slice(0, slash), id: id.slice(slash + 1) }
	}
	return {
		scopedModels: scoped.map((id) => ({ model: model(id) })),
		modelRegistry: { getAvailable: () => available.map(model) },
	} as unknown as ExtensionContext
}

describe('scoped model discovery', () => {
	it('intersects authentication and scope without confusing same-named providers or nested IDs', () => {
		const ctx = context(
			[
				'bridge/shared',
				'gateway/family/model',
				'missing/no-auth',
				'bridge/shared',
			],
			[
				'other/shared',
				'bridge/shared',
				'gateway/family/model',
				'other/unscoped',
			],
		)
		expect(scopedModelIds(ctx)).toEqual([
			'bridge/shared',
			'gateway/family/model',
		])
	})

	it('never broadens an empty scope to authenticated models', () => {
		expect(scopedModelIds(context([], ['provider/model']))).toEqual([])
	})

	it('returns fresh structured tool output instead of only UI notifications', async () => {
		let tool: any
		listAvailableModels({
			registerTool: (definition: unknown) => {
				tool = definition
			},
			registerCommand: () => {},
		} as unknown as ExtensionAPI)
		const ctx = context(
			['provider/first'],
			['provider/first', 'provider/second'],
		)
		const first = await tool.execute('1', {}, undefined, undefined, ctx)
		expect(first.structuredContent).toEqual({ models: ['provider/first'] })
		expect(JSON.parse(first.content[0].text)).toEqual(first.structuredContent)
		ctx.scopedModels = context(['provider/second'], []).scopedModels
		const second = await tool.execute('2', {}, undefined, undefined, ctx)
		expect(second.structuredContent).toEqual({ models: ['provider/second'] })
	})
})

describe('subagent requested-model guard', () => {
	function guard() {
		let handler: any
		subagentModelGuard({
			on: (_event: string, callback: unknown) => {
				handler = callback
			},
		} as unknown as ExtensionAPI)
		return handler
	}

	it.each([
		undefined,
		'model',
		'other/model',
		'provider/unscoped',
		'provider/no-auth',
	])(
		'blocks missing, fuzzy, unscoped or unauthenticated model %s, also on resume',
		(model) => {
			const ctx = context(
				['provider/model', 'provider/no-auth'],
				['provider/model', 'provider/unscoped', 'other/model'],
			)
			expect(
				guard()(
					{ toolName: 'subagent', input: { model, resume: 'existing-agent' } },
					ctx,
				),
			).toMatchObject({ block: true })
		},
	)

	it('allows only exact live IDs and blocks them after scope removal', () => {
		const handler = guard()
		const event = { toolName: 'subagent', input: { model: 'provider/model' } }
		expect(
			handler(event, context(['provider/model'], ['provider/model'])),
		).toBeUndefined()
		expect(handler(event, context([], ['provider/model']))).toMatchObject({
			block: true,
		})
	})

	it('does not constrain unrelated tools', () => {
		expect(
			guard()({ toolName: 'another_tool', input: {} }, context([], [])),
		).toBeUndefined()
	})
})
