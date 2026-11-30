import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const simPurity = {
  'no-restricted-properties': [
    'error',
    { object: 'Math', property: 'random', message: 'Sim is deterministic: use hash() from @hearthfall/style/rand.' },
    { object: 'crypto', property: 'getRandomValues', message: 'Sim is deterministic: use hash() from @hearthfall/style/rand.' },
    { object: 'Date', property: 'now', message: 'Sim never reads the wall clock.' },
    { object: 'performance', property: 'now', message: 'Sim never reads the wall clock.' },
  ],
  'no-restricted-globals': [
    'error',
    { name: 'Date', message: 'Sim never reads the wall clock.' },
    { name: 'performance', message: 'Sim never reads the wall clock.' },
    ...['window', 'document', 'navigator', 'localStorage', 'sessionStorage', 'requestAnimationFrame', 'setTimeout', 'setInterval', 'fetch'].map(
      (name) => ({ name, message: 'Sim is plain data in, plain data out: no DOM and no timers.' }),
    ),
  ],
  'no-restricted-imports': [
    'error',
    {
      paths: [{ name: 'three', message: 'Sim does not render. three stays in @hearthfall/style.' }],
      patterns: [
        { regex: '^three(/|$)', message: 'Sim does not render. three stays in @hearthfall/style.' },
        { regex: String.raw`^@hearthfall/style$`, message: 'Import @hearthfall/style/rand or @hearthfall/style/dims, not the renderer.' },
      ],
    },
  ],
};

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'docs/**', 'coverage/**', '**/dist/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'no-constant-condition': ['error', { checkLoops: false }],
      'prefer-const': ['error', { destructuring: 'all' }],
    },
  },
  {
    files: ['packages/sim/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: simPurity,
  },
  {
    files: ['tools/**/*.mjs', '*.mjs', 'eslint.config.js'],
    languageOptions: {
      globals: { process: 'readonly', console: 'readonly', Buffer: 'readonly', URL: 'readonly' },
    },
  },
);
