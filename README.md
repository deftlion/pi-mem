# pi-mem

`pi-mem` helps [pi](https://github.com/badlogic/pi-mono) remember past work. It uses a model to pull facts, a brief account of what happened, concept tags, and file references from tool results. It periodically turns these observations into session summaries and can load relevant memories when a new session starts.

Pi-mem stores observations and summaries in LanceDB and uses the Git remote to identify each project. You can search across projects by keyword or, if you configure embeddings, by meaning.

## Installation

```bash
pi install npm:pi-mem
```

To try pi-mem without installing it:

```bash
pi -e npm:pi-mem
```

## Configuration

Pi-mem works without a config file. To change the defaults, create `~/.pi/agent/pi-mem.json` or `~/.pi-mem/config.json`:

```json
{
  "enabled": true,
  "autoInject": true,
  "maxObservationLength": 4000,
  "summaryModel": "anthropic/claude-haiku-3",
  "indexSize": 10,
  "tokenBudget": 2000,
  "embeddingProvider": "openai",
  "embeddingModel": "text-embedding-3-small",
  "embeddingDims": 1536
}
```

| Setting | Default | Description |
|---------|---------|-------------|
| `enabled` | `true` | Set to `false` to turn off pi-mem. |
| `autoInject` | `true` | Load past memories at the start of a session. |
| `maxObservationLength` | `4000` | Character limit for each tool output observation. |
| `summaryModel` | Current session model | Model that writes session summaries. |
| `observerModel` | `summaryModel`, then the session model | Model that extracts observations from tool output. |
| `thinkingLevel` | Current session level | Thinking level for model calls. |
| `indexSize` | `10` | Maximum entries in the project memory index. |
| `tokenBudget` | `2000` | Token limit for memories loaded into a session. |
| `embeddingProvider` | None | Pi provider for semantic search. |
| `embeddingModel` | `text-embedding-3-small` | Model that generates embeddings. |
| `embeddingDims` | `1536` | Number of dimensions in each embedding. |

### Embeddings

Keyword search works without embeddings. To search by meaning, choose a provider from `~/.pi/agent/models.json` that supports the OpenAI-compatible `/v1/embeddings` endpoint. Set `embeddingDims` to match the model:

```json
{
  "embeddingProvider": "openai",
  "embeddingModel": "text-embedding-3-small",
  "embeddingDims": 1536
}
```

## Storage

The database lives in `~/.pi-mem/lancedb/`. You can keep your config file alongside it:

```
~/.pi-mem/
├── lancedb/                      # Observation store (LanceDB)
└── config.json                   # User preferences (optional)
```

## Commands

Run `/mem` to see the project, observation count, and vector database status.

## Memory tools

Use `search` to find candidate IDs and `timeline` to see them in context. Then call `get_observations` only for the IDs you want to read in full.

### `search`

Find past observations and summaries by keyword:

```
search({ query: "authentication flow" })
search({ query: "authentication", project: "my-app", limit: 5 })
```

### `timeline`

See what happened before and after an observation:

```
timeline({ anchor: "abc12345" })
timeline({ query: "auth bug", depth_before: 5, depth_after: 5 })
```

### `get_observations`

Read the full entries for the IDs you selected:

```
get_observations({ ids: ["abc12345", "def67890"] })
```

### `save_memory`

Save a note for a future session:

```
save_memory({
  text: "Decided to use PostgreSQL for ACID transactions",
  title: "Database choice",
  concepts: ["decision", "architecture"]
})
```

## Privacy

Wrap sensitive text in tool output with `<private>` tags. Pi-mem redacts the text before recording an observation:

```
API key: <private>example-key</private>
```

## Development scripts

These scripts are available in the source checkout, not the npm package.

| Script | Purpose |
|---------|---------|
| [`scripts/pi-mem-scratch.sh`](scripts/pi-mem-scratch.sh) | Prepare and test a scratch Pi profile. |
| [`scripts/pi-mem-rollout.mjs`](scripts/pi-mem-rollout.mjs) | Guard, switch, or restore a Pi package registration. |
| [`scripts/lancedb-fts-where-bug.mjs`](scripts/lancedb-fts-where-bug.mjs) | Check how LanceDB handles full-text search with a filter after rows are added. |
| [`scripts/migrate-to-observations.mjs`](scripts/migrate-to-observations.mjs) | Historical migration from Markdown memories to the legacy `observations` table. It writes to `~/.pi-mem/lancedb/` and does not migrate to `observations_v2`. |

## License

MIT
