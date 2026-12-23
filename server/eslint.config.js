import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * Type-aware linting, the same shape as the client's config. Two tsconfigs:
 * the app in src/, and the tooling and tests at the root, outside it.
 */
export default tseslint.config(
  /*
   * `storage` is in here for an unobvious reason: an HLS segment is a `.ts`
   * file. A developer who has encoded one video locally has a few hundred
   * files under STORAGE_DIR that match `**\/*.ts`, and ESLint hands every one
   * of them to the TypeScript parser, which reports each as an error for not
   * being in any tsconfig. Uploaded media is not source and was never meant
   * to be linted; it is only the extension they share.
   */
  { ignores: ["dist", "node_modules", "prisma/migrations", "storage"] },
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
