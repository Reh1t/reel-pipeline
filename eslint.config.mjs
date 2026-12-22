import { config } from "@remotion/eslint-config-flat";

// scripts/ is Node code (CLIs, the studio server), not the browser bundle.
const node = Object.fromEntries(
  [
    "process",
    "console",
    "Buffer",
    "URL",
    "URLSearchParams",
    "fetch",
    "AbortController",
    "AbortSignal",
    "setTimeout",
    "clearTimeout",
    "setInterval",
    "clearInterval",
    "TextDecoder",
    "TextEncoder",
    "structuredClone",
    "performance",
  ].map((g) => [g, "readonly"]),
);

export default [
  ...config,
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: { globals: node },
    rules: {
      "@remotion/non-pure-animation": "off", // no frames here: these are Node CLIs
      // `const { say, ...rest } = s` drops a field on purpose
      "@typescript-eslint/no-unused-vars": [
        "error",
        { ignoreRestSiblings: true },
      ],
    },
  },
  {
    files: ["site/**"],
    rules: { "@remotion/non-pure-animation": "off" }, // the web page: ordinary React, not a render
  },
];
