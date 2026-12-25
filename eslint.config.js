import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/playwright-report/**',
      '**/test-results/**',
      '**/.cache/**',
      'artifacts/**',
      'blob-report/**',
      'src/demo/public/**',
      '.github/agents/**',
      'recordings/*.spec.ts',
    ],
  },
  js.configs.recommended,
  {
    files: ['src/console/public/*.js'],
    languageOptions: {
      globals: {
        document: 'readonly',
        window: 'readonly',
        console: 'readonly',
        location: 'readonly',
        fetch: 'readonly',
        lucide: 'readonly',
        navigator: 'readonly',
        EventSource: 'readonly',
        ResizeObserver: 'readonly',
        setInterval: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
      },
    },
  },
  ...tseslint.configs.recommended,
  {
    files: ['scripts/**/*.{mjs,cjs}'],
    languageOptions: {
      globals: { process: 'readonly', __dirname: 'readonly', require: 'readonly' },
    },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    files: ['**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
);
