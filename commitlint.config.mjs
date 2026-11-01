export default {
  rules: {
    'type-enum': [2, 'always', [
      'feat',
      'fix',
      'refactor',
      'style',
      'test',
      'docs',
      'chore',
      'agent',
    ]],
    'type-empty': [2, 'never'],
    'type-case': [2, 'always', 'lower-case'],
    'subject-empty': [2, 'never'],
    'header-max-length': [2, 'always', 72],
  },
}
