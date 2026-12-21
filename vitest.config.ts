import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'goal',
          include: ['packages/goal/tests/goal.test.ts'],
        },
      },
      {
        test: {
          name: 'scoped-models',
          include: ['packages/select-model/tests/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'session-tags',
          include: ['packages/session-tags/tests/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'pi-wakatime',
          include: ['packages/pi-wakatime/tests/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'pi-tmux-name',
          include: ['packages/pi-tmux-name/tests/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'session-tracker',
          include: ['packages/session-tracker/tests/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'tasks',
          include: ['packages/task/tests/**/*.test.ts', 'scripts/tooling/**/*.test.ts'],
        },
      },
    ],
  },
})
