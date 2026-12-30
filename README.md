# Prompt Library And Tester

Save prompts, render them with variables, and compare model outputs side by side
with scoring, cost estimates, and a persisted run history. Built in strict
TypeScript with **zero runtime dependencies** on Node.js 22 or newer.

Copyright (c) 2026 Aryanmouli Cherupalli. MIT licensed, see [LICENSE](LICENSE).

## Why

Prompt tweaks are usually judged by gut feel. This tool turns that into data:
keep every prompt versioned in a library, run one prompt against several model
configs at once, and score each output on keyword coverage, substance, latency,
token use, and estimated cost. Every run is saved, so you can compare today's
winner against last week's and export a Markdown or JSON report.

## Features

- **Prompt library CRUD** with tags, search, duplicate, and full version history
  (editing a template bumps the version; old versions stay renderable).
- **Variables**: `{{var}}` placeholders plus `{{var:default}}` defaults.
  Rendering fails with a clear list of every missing variable.
- **Side-by-side test runs** against multiple model configs in parallel,
  sorted by composite score with a declared winner.
- **Offline demo providers** (concise, detailed, bulleted, creative styles),
  deterministic so comparisons are reproducible with no network and no key.
  Demo prompts and demo models are clearly labelled demo.
- **Optional OpenAI-compatible HTTP provider**: credentials come only from the
  `PROMPT_TESTER_API_KEY` and `PROMPT_TESTER_BASE_URL` environment variables.
  No key is ever hardcoded or stored.
- **Scoring**: output length and words, keyword coverage, latency, token
  estimate (about 4 characters per token), cost estimate from a per-model
  pricing table (USD per 1k input/output tokens), and a 0 to 100 composite.
- **Run history** persisted in a JSON file store with atomic writes, plus
  run-to-run comparison with per-model score deltas.
- **Export** any run as a Markdown comparison report or JSON.
- **CLI, library API, and a web dashboard** (plain `node:http`, no framework)
  showing the side-by-side cards with the winner highlighted.

## Architecture

```
src/
  types.ts      Prompt, model, run, and score types
  template.ts   Variable extraction and rendering
  scoring.ts    Token/cost estimates and the composite score
  providers.ts  Deterministic demo providers + OpenAI-compatible HTTP provider
  seed.ts       Demo prompts and demo model configs (labelled demo)
  store.ts      JSON file store (atomic writes) and in-memory store
  service.ts    PromptLibrary: CRUD, runs, history, comparison, stats
  report.ts     Markdown and JSON report export
  server.ts     node:http dashboard and JSON API
  cli.ts        Command line interface
  index.ts      Public library exports
test/           node:test suite (49 tests)
examples/       Library usage example
```

The composite score weights keyword coverage 50 points, substance (word count,
capped) 25, speed 15, and cost efficiency 10.

## How to run

Requires Node.js 22 or newer (developed and verified on Node 24).

```bash
npm install          # dev dependencies only: typescript and @types/node
npm test             # build + 49 tests
npm run typecheck    # strict TypeScript, no emit
npm run demo         # seed demo data, run a comparison, print the report
npm run serve        # dashboard at http://localhost:4173
```

CLI examples:

```bash
node dist/src/cli.js seed
node dist/src/cli.js add --name "Standup Update" \
  --template "Summarize {{yesterday}} and {{today}} for the team" --tags work,team
node dist/src/cli.js list --tag work
node dist/src/cli.js render standup-update --set yesterday="shipped the API" --set today="writing tests"
node dist/src/cli.js run product-launch-blurb-demo \
  --set product=FocusFlow --set audience="busy teams" \
  --set problem="scattered tasks" --set launch_date=Monday \
  --keywords FocusFlow,launch
node dist/src/cli.js history --limit 10
node dist/src/cli.js compare <runIdA> <runIdB>
node dist/src/cli.js export <runId> --format md --out report.md
node dist/src/cli.js models
```

The store path defaults to `./data/store.json`; override it with `--store <path>`
or the `PROMPT_TESTER_STORE` environment variable.

To run against a real OpenAI-compatible endpoint, add a model with provider
`openai-compatible` through the library API and set the environment variables:

```bash
export PROMPT_TESTER_API_KEY="your key"
export PROMPT_TESTER_BASE_URL="https://api.openai.com/v1"
```

## Real demo output

Captured from `node dist/src/cli.js demo` against a fresh store:

```text
Run run-56a0644d - Product Launch Blurb (demo) (v1) - winner: demo-detailed
Rendered: Write a launch announcement for FocusFlow, a tool that helps busy teams with scattered tasks. Tone: upbeat. Mention the launch date next Monday.

Demo Detailed (demo) | composite 65.6 | 86 words | 50% keywords | 328ms | 170 tokens | $0.000876
  Here is a thorough take on FocusFlow, Mention, Monday. First, understand the goal behind FocusFlow and who it serves. Second, break the work into small steps, validate each step with real feedback, and watch for edge cases around Mention. Third, document decisions so the next person can follow the reasoning. Finally, review the outcome against the original goal, note what worked about Monday, and iterate. A careful pass like this usually beats a rushed one, because small verified steps compound into a reliable result over time.

Demo Creative (demo) | composite 57.2 | 41 words | 50% keywords | 211ms | 95 tokens | $0.000319
  Imagine FocusFlow as a garden: plant the idea, water it with feedback, and prune anything that does not help it grow. That is how FocusFlow, Mention, Monday turns from a rough sketch into something people actually love to use every day.

Demo Bulleted (demo) | composite 56 | 34 words | 50% keywords | 183ms | 88 tokens | $0.000192
  Key points on FocusFlow, Mention, Monday:
  - Start with FocusFlow and define success clearly
  - Cover Mention before adding extras
  - Check Monday with a quick test
  - Ship small, gather feedback, then improve

Demo Concise (demo) | composite 53.9 | 19 words | 50% keywords | 52ms | 68 tokens | $0.000066
  In short: focus on FocusFlow, Mention, Monday. Start with FocusFlow, keep it simple, and measure the result before expanding.

--- Markdown report ---
```

## Real test output

Captured from `npm test` (tail):

```text
✔ scoreOutput penalizes missing keywords (0.395323ms)
✔ scoreOutput penalizes slow latency (1.056434ms)
ℹ tests 49
ℹ suites 0
ℹ pass 49
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 482.496311
```

Strict typecheck (`npm run typecheck`) passes with zero errors, and
`npm audit` reports 0 vulnerabilities.

## Library usage

See [examples/library-usage.ts](examples/library-usage.ts). In short:

```ts
import { JsonFileStore, PromptLibrary } from "prompt-library-tester";

const library = new PromptLibrary(new JsonFileStore("./data/store.json"));
library.seedDemo();
const run = await library.run("Explain Like I Am New (demo)", {
  values: { topic: "caching", background: "basic coding" },
  expectedKeywords: ["caching"],
});
console.log(run.winnerModelId, run.results[0]?.score.composite);
```

## License

MIT. Copyright (c) 2026 Aryanmouli Cherupalli.
