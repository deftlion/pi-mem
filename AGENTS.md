# Repository Guidelines

## Project Structure & Module Organization
`pi-mem` is a flat ESM TypeScript package (`"type": "module"`) for the `pi` coding agent, with `./index.ts` as its entry point (`package.json` `pi.extensions`). Core modules live at the repository root:
- `observation-store.ts` — LanceDB vector and full-text storage
- `observer.ts`, `observer-agent.ts` — tool observation capture and LLM extraction
- `compression-agent.ts` — checkpoint session summarization
- `context-injection.ts`, `tools.ts`, `memory-browser.ts` — recall, LLM tools, and TUI browser
- `config.ts`, `mode-config.ts`, `privacy.ts`, `project.ts`, `xml-parser.ts` — configuration, `<private>` filtering, project slugs, and XML parsing

Specs and change proposals live in `openspec/`. Rollout and migration helpers live in `scripts/` (`pi-mem-rollout.mjs`, `pi-mem-scratch.sh`) and root `*.mjs` files. Tests live at the root (`project.test.ts`, `test-agent-end-lifecycle.test.ts`, `test-checkpoint-summarization.ts`).

## Build, Test, and Development Commands
`package.json` defines no npm scripts; `pi` loads `./index.ts` directly.
- `pi -e ./index.ts` — try the local extension in `pi` (published package: `pi -e npm:pi-mem`).
- `node --experimental-strip-types project.test.ts` — run project slug normalization tests.
- `bun test test-agent-end-lifecycle.test.ts` — run the `bun:test` lifecycle and checkpoint suite.
- `bun test-checkpoint-summarization.ts` — run the LanceDB checkpoint summarization script.

`tsconfig.json` defines strict compiler settings (`strict: true`, `outDir: "dist"`), with no build or test CI workflow; `.github/workflows/release.yml` publishes to npm on `main` pushes when `package.json` `version` changes (Node 22). These commands were gathered from repository files and were not run during guide generation.

## Coding Style & Naming Conventions
- Write strict TypeScript (`ES2022`/`ESNext`) using tabs, double quotes, and semicolons (`.mjs` scripts use 2 spaces and single quotes).
- Use `kebab-case` filenames, `camelCase` functions/variables, and `PascalCase` types/classes.
- Use `node:` prefixes for built-ins and `.js` extensions on relative imports in runtime modules (e.g., `import { loadConfig } from "./config.js";`).
- No formatter or linter is configured; match surrounding file style.

## Testing Guidelines
- Name root tests `test-*.ts` (or update `package.json` `files` exclusions) so tests stay out of published tarballs.
- Isolate LanceDB writes in `os.tmpdir()` or mock modules with `bun:test`; never mutate `~/.pi-mem/`. No coverage threshold is enforced.

## Commit & Pull Request Guidelines
- Follow Conventional Commits from Git history (`feat:`, `fix:`, `build:`, `chore(scope):`) with short, imperative subjects.
- In PRs, summarize changes, list verification commands run, and update `README.md` or `openspec/` for user-facing changes. Never commit secrets or local config (`~/.pi-mem/`), and preserve `<private>` tag stripping.
