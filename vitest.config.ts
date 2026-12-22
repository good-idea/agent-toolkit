import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'goal',
          include: ['packages/pi-cli/goal/tests/goal.test.ts'],
        },
      },
      {
        test: {
          name: 'scoped-models',
          include: ['packages/pi-cli/select-model/tests/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'session-tags',
          include: ['packages/pi-cli/session-tags/tests/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'pi-wakatime',
          include: ['packages/pi-cli/pi-wakatime/tests/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'pi-tmux-name',
          include: ['packages/pi-cli/pi-tmux-name/tests/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'session-tracker',
          include: [
            'packages/pi-cli/session-tracker/tests/**/*.test.ts',
            'packages/session-tracker/tests/**/*.test.ts',
          ],
        },
      },
      {
        test: {
          name: 'tasks',
          include: ['packages/pi-cli/task/tests/**/*.test.ts', 'scripts/tooling/**/*.test.ts'],
        },
      },
    ],
  },
})
