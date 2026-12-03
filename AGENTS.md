# Repository Guidelines

## Where things live

`pi-mem` is an ESM TypeScript extension for the `pi` coding agent. In `package.json`, `pi.extensions` points to the entry point, `./src/index.ts`.

- `src/observation-store.ts` stores observations in LanceDB for vector and full-text search.
- `src/observer.ts` captures tool results. `src/observer-agent.ts` extracts observations with a model.
- `src/compression-agent.ts` writes session summaries at checkpoints.
- `src/context-injection.ts` loads past memories, `src/tools.ts` exposes memory tools to the model, and `src/memory-browser.ts` displays memories in the terminal.
- `src/config.ts` and `src/mode-config.ts` handle settings.
- `src/privacy.ts` filters private content, `src/project.ts` identifies projects, and `src/xml-parser.ts` parses XML.

Specs and proposals live in `openspec/`. See `scripts/pi-mem-rollout.mjs`, `scripts/pi-mem-scratch.sh`, and the root `*.mjs` files for rollout and migration helpers.

## Run and test

Pi loads the TypeScript entry point directly. The repo has no npm scripts.

| Command | Use |
|---------|-----|
| `pi -e ./src/index.ts` | Try the local extension. |
| `pi -e npm:pi-mem` | Try the published package. |
| `node --experimental-strip-types tests/project.test.ts` | Test project slug normalization. |
| `bun test tests/test-agent-end-lifecycle.test.ts` | Run the lifecycle and checkpoint tests. |
| `bun tests/test-checkpoint-summarization.ts` | Run the LanceDB checkpoint summarization script. |

`tsconfig.json` sets `strict: true`, `rootDir: "src"`, and `outDir: "dist"`. CI neither builds nor tests the package. When a push to `main` changes the version in `package.json`, `.github/workflows/release.yml` publishes to npm with Node 22.

## Style

- Write strict TypeScript (`ES2022`/`ESNext`) with tabs, double quotes, and semicolons. In `.mjs` scripts, use two spaces and single quotes.
- Use `kebab-case` for filenames, `camelCase` for functions and variables, and `PascalCase` for types and classes.
- Prefix built-in imports with `node:`. In runtime modules, end relative imports with `.js`, as in `import { loadConfig } from "./config.js";`.
- Match the surrounding code. The repo has no formatter or linter.

## Tests

Put tests in `tests/` to keep them out of the published package. The `files` field in `package.json` lists only `src/**/*.ts`.

For LanceDB tests, write to a temporary directory under `os.tmpdir()` or mock the modules with `bun:test`. Never write to `~/.pi-mem/` in tests. There is no minimum coverage requirement.

## Commits and pull requests

Use short, imperative Conventional Commit subjects with prefixes such as `feat:`, `fix:`, `build:`, or `chore(scope):`.

In pull requests, summarize what changed and list the commands you ran to verify it. Document user-facing changes in `README.md` or `openspec/`. Keep secrets and local config out of Git. Preserve `<private>` tag stripping.
