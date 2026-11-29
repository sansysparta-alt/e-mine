// ESLint (configuration « flat » unique pour tout le monorepo)
import js from "@eslint/js";
import nextVitals from "eslint-config-next/core-web-vitals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/.next/**",
      "**/.turbo/**",
      "**/coverage/**",
      "**/next-env.d.ts",
      "packages/api-client/src/generated/**",
      "api/**",
      "_client/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...nextVitals,
  {
    settings: { next: { rootDir: ["apps/web/", "apps/app/"] } },
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  {
    // Leçon de recette L-04 (docs/09-lecons-recette.md) : un seul endroit formate nombres, montants
    // et dates (heure de Conakry, « − 15 000 GNF »), packages/ui/src/format.ts.
    files: ["apps/*/src/**/*.{ts,tsx}", "packages/ui/src/**/*.{ts,tsx}"],
    ignores: ["packages/ui/src/format.ts", "**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: "MemberExpression[object.name='Intl']",
          message: "Formats : utiliser packages/ui/src/format.ts (formaterDate, formaterGnf…).",
        },
        {
          selector: "CallExpression[callee.property.name=/^toLocale/]",
          message: "Formats : utiliser packages/ui/src/format.ts, jamais toLocale…().",
        },
      ],
    },
  },
  {
    // Fichiers JS : parseur typescript-eslint (celui de Next exige next/babel, introuvable hors des apps)
    files: ["**/*.js", "**/*.mjs"],
    languageOptions: {
      parser: tseslint.parser,
      globals: { process: "readonly", console: "readonly" },
    },
  },
);
