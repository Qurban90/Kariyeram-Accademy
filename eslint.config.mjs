// ESLint 9 (flat config). Məqsəd: üslub yox, real xəta tutmaq (D-204). Formatlama qaydası və Prettier yoxdur.
// "error" yalnız hazırda pozuntusu olmayan qaydalardır (CI-ni sındırır); mövcud kodda pozuntusu olanlar "warn"-dır:
// görünür qalır, amma CI-ni dayandırmır. Pozuntunu `eslint-disable` ilə gizlətmə, kodu düzəlt.
import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'

// Bütün JS/TS fayllarında: ucuz, yalançı siqnalı az olan xəta tutucular.
const coreRules = {
  'no-async-promise-executor': 'error',
  'no-compare-neg-zero': 'error',
  'no-cond-assign': 'error',
  'no-constant-binary-expression': 'error',
  'no-constant-condition': ['error', { checkLoops: 'allExceptWhileTrue' }],
  'no-dupe-else-if': 'error',
  'no-dupe-keys': 'error',
  'no-duplicate-case': 'error',
  'no-empty-pattern': 'error',
  'no-ex-assign': 'error',
  'no-fallthrough': 'error',
  'no-func-assign': 'error',
  'no-import-assign': 'error',
  'no-loss-of-precision': 'error',
  'no-self-assign': 'error',
  'no-self-compare': 'error',
  'no-sparse-arrays': 'error',
  'no-unreachable': 'error',
  'no-unsafe-finally': 'error',
  'no-unsafe-negation': 'error',
  'no-unsafe-optional-chaining': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error',
}

// Tip məlumatı tələb edən qaydalar: tutulmayan/itən promise (rədd olunması səssiz itir).
const typedRules = {
  '@typescript-eslint/await-thenable': 'error',
  '@typescript-eslint/no-floating-promises': 'warn',
  '@typescript-eslint/no-misused-promises': 'warn',
}

export default defineConfig(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/web-build/**',
      '**/.expo/**',
      '**/coverage/**',
      '**/.claude/**',
      'tests/e2e/mock/.dist/**',
      'tests/e2e/mock/artifacts/**',
      'supabase/.pgtest/**',
      'supabase/.temp/**',
      'supabase/.branches/**',
      // Üçüncü tərəf kodu (Deno üçün köçürülmüş, minify olunmuş paketlər).
      'supabase/functions/_vendor/**',
      'docs/**',
    ],
  },
  {
    linterOptions: {
      // Lazımsız `eslint-disable` şərhi xəbərdarlıq verir (məs. apps/app/app/live/[id].tsx).
      reportUnusedDisableDirectives: 'warn',
    },
  },
  {
    files: ['**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
      ecmaVersion: 'latest',
      sourceType: 'module',
    },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: coreRules,
  },
  {
    // Tip yoxlamalı hissə: hər paket öz tsconfig-i ilə (tətbiq, core, Edge Functions).
    // supabase/functions Deno-dadır, amma tsconfig + deno-shim.d.ts ilə `npm run typecheck`-dən keçir, ona görə daxildir.
    files: [
      'apps/app/**/*.{ts,tsx}',
      'packages/core/src/**/*.ts',
      'supabase/functions/**/*.ts',
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: typedRules,
  },
  {
    files: ['apps/app/**/*.{js,jsx,ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
)
