# Repository Guidelines

## Project Structure & Module Organization
`pi-mem` is an ESM TypeScript package (`"type": "module"`) for the `pi` coding agent, with `./src/index.ts` as its entry point (`package.json` `pi.extensions`). Core modules live in `src/`:
- `src/observation-store.ts` — LanceDB vector and full-text storage
- `src/observer.ts`, `src/observer-agent.ts` — tool observation capture and LLM extraction
- `src/compression-agent.ts` — checkpoint session summarization
- `src/context-injection.ts`, `src/tools.ts`, `src/memory-browser.ts` — recall, LLM tools, and TUI browser
- `src/config.ts`, `src/mode-config.ts`, `src/privacy.ts`, `src/project.ts`, `src/xml-parser.ts` — configuration, `<private>` filtering, project slugs, and XML parsing

Specs and change proposals live in `openspec/`. Rollout and migration helpers live in `scripts/` (`pi-mem-rollout.mjs`, `pi-mem-scratch.sh`) and root `*.mjs` files. Tests live in `tests/` (`tests/project.test.ts`, `tests/test-agent-end-lifecycle.test.ts`, `tests/test-checkpoint-summarization.ts`).

## Build, Test, and Development Commands
`package.json` defines no npm scripts; `pi` loads `./src/index.ts` directly.
- `pi -e ./src/index.ts` — try the local extension in `pi` (published package: `pi -e npm:pi-mem`).
- `node --experimental-strip-types tests/project.test.ts` — run project slug normalization tests.
- `bun test tests/test-agent-end-lifecycle.test.ts` — run the `bun:test` lifecycle and checkpoint suite.
- `bun tests/test-checkpoint-summarization.ts` — run the LanceDB checkpoint summarization script.

`tsconfig.json` defines strict compiler settings (`strict: true`, `rootDir: "src"`, `outDir: "dist"`), with no build or test CI workflow; `.github/workflows/release.yml` publishes to npm on `main` pushes when `package.json` `version` changes (Node 22).

## Coding Style & Naming Conventions
- Write strict TypeScript (`ES2022`/`ESNext`) using tabs, double quotes, and semicolons (`.mjs` scripts use 2 spaces and single quotes).
- Use `kebab-case` filenames, `camelCase` functions/variables, and `PascalCase` types/classes.
- Use `node:` prefixes for built-ins and `.js` extensions on relative imports in runtime modules (e.g., `import { loadConfig } from "./config.js";`).
- No formatter or linter is configured; match surrounding file style.

## Testing Guidelines
- Place tests in `tests/` so they stay out of published tarballs (`package.json` `files` only ships `src/**/*.ts`).
- Isolate LanceDB writes in `os.tmpdir()` or mock modules with `bun:test`; never mutate `~/.pi-mem/`. No coverage threshold is enforced.

## Commit & Pull Request Guidelines
- Follow Conventional Commits from Git history (`feat:`, `fix:`, `build:`, `chore(scope):`) with short, imperative subjects.
- In PRs, summarize changes, list verification commands run, and update `README.md` or `openspec/` for user-facing changes. Never commit secrets or local config (`~/.pi-mem/`), and preserve `<private>` tag stripping.
