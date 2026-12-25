// The linter: ESLint's and typescript-eslint's recommended rules, over the TypeScript and the configs. How the code is
// laid out is Prettier's (see .prettierrc.json), not the linter's.
import js from '@eslint/js'
import { defineConfig } from 'eslint/config'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// What the shared code may not read: it is run alike by the server and by every page (the factory in lockstep, see
// sim/entity.ts), so it must come out the same on each, and a clock or Math.random does not. (Random numbers there come
// from a seed: see rng.ts. The reliable stream's timing is the network's, not the game's.)
const ALIKE = 'Shared code runs alike on the server and every page: no clocks, and random numbers from a seed (see rng.ts).'

export default defineConfig(
  { ignores: ['**/dist/**', 'bench/profiles/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      // TypeScript itself reports what is declared and never used (noUnusedLocals, noUnusedParameters in each tsconfig),
      // and it leaves alone what a rest element leaves out of a copy on purpose.
      '@typescript-eslint/no-unused-vars': 'off',
    },
  },
  {
    files: ['packages/shared/src/**/*.ts'],
    ignores: ['packages/shared/src/reliable-stream.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: ALIKE },
        { object: 'Date', property: 'now', message: ALIKE },
        { object: 'performance', property: 'now', message: ALIKE },
      ],
      'no-restricted-syntax': ['error', { selector: "NewExpression[callee.name='Date']", message: ALIKE }],
    },
  },
)
