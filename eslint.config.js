const eslint = require("@eslint/js");
const path = require("node:path");
const { defineConfig, includeIgnoreFile } = require("eslint/config");
const tseslint = require("typescript-eslint");
const angular = require("angular-eslint");

const noUntaggedComments = {
  meta: {
    type: "suggestion",
    schema: [],
    messages: {
      untagged:
        "Delete this comment and make the code say it. If a dependency, platform, vendor or protocol forces the behavior, start the comment with `external: `.",
    },
  },
  create: (context) => ({
    Program() {
      for (const comment of context.sourceCode.getAllComments()) {
        const text = comment.value.trim();
        if (comment.type === "Shebang" || text.startsWith("external: ") || text === "prettier-ignore") continue;
        context.report({ loc: comment.loc, messageId: "untagged" });
      }
    },
  }),
};

module.exports = defineConfig([
  includeIgnoreFile(path.join(__dirname, ".gitignore")),
  {
    plugins: { local: { rules: { "no-untagged-comments": noUntaggedComments } } },
    linterOptions: { noInlineConfig: true },
    rules: { "local/no-untagged-comments": "error" },
  },
  {
    files: ["**/*.ts"],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      "@angular-eslint/directive-selector": [
        "error",
        {
          type: "attribute",
          prefix: "app",
          style: "camelCase",
        },
      ],
      "@angular-eslint/component-selector": [
        "error",
        {
          type: "element",
          prefix: "app",
          style: "kebab-case",
        },
      ],
    },
  },
  {
    files: ["**/*.html"],
    extends: [
      angular.configs.templateRecommended,
      angular.configs.templateAccessibility,
    ],
    rules: {},
  }
]);
