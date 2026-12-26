# Agent instructions

Run `pnpm check` before finishing (requires `ast-grep` and `rumdl` on `PATH`). Code and config
files carry zero comments of any kind, except parser-required `#!/usr/bin/env node` shebangs in
executable entry files (`src/cli/index.ts`, `scripts/guards.ts`); put explanations in names, types,
tests, or commit messages.

The browser suites in `tests/e2e/` are skipped without a warning when no Chrome or Chromium is found.
Set `DITHERED_CHROME` to its path, and do not count a run that skipped them as a passing check.

Follow these repository constraints:

- Delete orphaned files, symbols, CSS, types, dependencies, and tests before adding replacements.
- Use `kebab-case` filenames and directory-as-namespace across `src/`, `scripts/`, and `tests/`.
- Keep Biome (`@biomejs/biome`) as the sole formatter and linter.
- Keep every `.ts`, `.tsx`, and `.css` module at or below 400 non-blank lines after Biome
  formatting. Keep generous blank-line grouping and split cohesive modules instead of compressing
  whitespace.
- Keep runtime dependencies at or below the ceiling enforced by `scripts/guards.ts`, with no
  install lifecycle scripts.
- Use strict TypeScript and pure ESM with explicit `.ts` relative imports. Never use `any`,
  `as unknown as`, non-null assertions (`!`), or empty `catch` blocks anywhere, including tests;
  use explicit type guards or named helpers (`defined`, `bestEffort` in `src/core/safety.ts`).
- Decode data from outside the program (requests, WebSocket frames, files, storage, share hashes)
  with Effect Schema through `src/core/decode.ts`, and throw the tagged errors of
  `src/core/errors.ts`.
- Style the studio with Tailwind utilities in components. Keep every colour, size, radius, shadow,
  and duration token in `src/web/styles/tokens.css`, put other custom CSS in a layer or `@utility`,
  and never select elements by a styling class in runtime code or tests.
- Support Baseline 2025 in the studio: a feature that every major browser shipped by the end of 2025
  needs no fallback. A newer or non-Baseline feature needs detection (`@supports`, `CSS.supports`, or
  a property check) with a light fallback, a plain final state where it is ignored, or a clear
  message. Add no polyfills and never infer support from the user agent.
- Keep the layers one-way: `src/core/` imports no other layer, `src/web/` and `src/server/` import
  only `src/core/`, `src/mcp/` imports `src/core/` and `src/server/`, and `src/cli/` may import those
  three. The one exception is `src/server/http.ts`, which imports `src/mcp/http.ts` to mount `/mcp`.
- Preserve full surface parity across the CLI (`src/cli/`), MCP (`src/mcp/`), REST (`src/server/`),
  and the browser studio (`src/web/`, two modes only: Avatar and Background).
- Keep prose factual and plain: no em dashes, no exclamation marks, no marketing vocabulary, no
  inline `#` comments in README code blocks, and no private organization references.
- Use single-line conventional commits (`type(scope): subject`) with no trailers, and stage
  explicit file paths.
