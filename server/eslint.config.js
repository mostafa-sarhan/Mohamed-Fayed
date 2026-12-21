import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * Type-aware linting, the same shape as the client's config. Two tsconfigs:
 * the app in src/, and the tooling and tests at the root, outside it.
 */
export default tseslint.config(
  { ignores: ["dist", "node_modules", "prisma/migrations"] },
  {
    files: ["**/*.ts"],
    extends: [js.configs.recommended, ...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      ecmaVersion: 2023,
      globals: globals.node,
      parserOptions: {
        project: ["./tsconfig.json", "./tsconfig.node.json", "./tsconfig.test.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // The codebase already marks a parameter it must declare but does not
      // use with a leading underscore — Express decides these signatures, not
      // us: an error handler is only recognised by its four arguments.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
);
