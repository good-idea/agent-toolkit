import { defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		projects: [
			{
				test: {
					name: 'scoped-models',
					include: ['extensions/tests/**/*.test.ts'],
				},
			},
			{
				test: {
					name: 'tasks',
					include: ['scripts/tasks/**/*.test.ts'],
				},
			},
		],
	},
})
