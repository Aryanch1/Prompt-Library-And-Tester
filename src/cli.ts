#!/usr/bin/env node
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { runToJson, runToMarkdown } from "./report.js";
import { serveDashboard } from "./server.js";
import { PromptLibrary } from "./service.js";
import { JsonFileStore } from "./store.js";
import { extractVariables } from "./template.js";
import type { RunRecord } from "./types.js";

const HELP = `Prompt Library And Tester

Usage: prompt-tester [--store <path>] <command> [options]

Commands:
  seed                                   Seed demo prompts and demo models
  add --name <name> --template <text> [--description <text>] [--tags a,b]
  list [--tag <tag>] [--search <text>]   List prompts
  show <id-or-name>                      Show one prompt with versions and variables
  update <id-or-name> [--template <text>] [--tags a,b] [--note <text>]
  delete <id-or-name>
  render <id-or-name> [--set key=value ...]
  models                                 List model configs
  run <id-or-name> [--set key=value ...] [--models id,id] [--keywords a,b]
  compare <runIdA> <runIdB>              Compare two runs
  history [--limit <n>]                  List past runs
  export <runId> [--format md|json] [--out <path>]
  serve [--port <n>]                     Start the web dashboard (default 4173)
  demo                                   Seed, run a demo comparison, print the report

Store path: --store, else PROMPT_TESTER_STORE, else ./data/store.json
HTTP provider credentials come only from PROMPT_TESTER_API_KEY / PROMPT_TESTER_BASE_URL.
`;

interface ParsedArgs {
  store: string;
  command: string;
  positional: string[];
  flags: Map<string, string[]>;
}

export function parseArgs(argv: string[]): ParsedArgs {
  let store = process.env["PROMPT_TESTER_STORE"] ?? resolve("data/store.json");
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--store") store = resolve(argv[++i] ?? store);
    else rest.push(argv[i]!);
  }
  const [command = "help", ...tail] = rest;
  const positional: string[] = [];
  const flags = new Map<string, string[]>();
  for (let i = 0; i < tail.length; i++) {
    const arg = tail[i]!;
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const value = tail[i + 1] !== undefined && !tail[i + 1]!.startsWith("--") ? tail[++i]! : "true";
      flags.set(key, [...(flags.get(key) ?? []), value]);
    } else {
      positional.push(arg);
    }
  }
  return { store, command, positional, flags };
}

function flag(args: ParsedArgs, name: string): string | undefined {
  return args.flags.get(name)?.at(-1);
}

function parseSets(args: ParsedArgs): Record<string, string> {
  const values: Record<string, string> = {};
  for (const entry of args.flags.get("set") ?? []) {
    const eq = entry.indexOf("=");
    if (eq > 0) values[entry.slice(0, eq)] = entry.slice(eq + 1);
  }
  return values;
}

function splitList(value: string | undefined): string[] {
  return value ? value.split(",").map((s) => s.trim()).filter(Boolean) : [];
}

export function formatRun(run: RunRecord): string {
  const lines = [
    `Run ${run.id} - ${run.promptName} (v${run.promptVersion}) - winner: ${run.winnerModelId ?? "none"}`,
    `Rendered: ${run.renderedPrompt}`,
    "",
  ];
  for (const result of run.results) {
    const s = result.score;
    lines.push(
      `${result.modelName} | composite ${s.composite} | ${s.outputWords} words | ` +
        `${Math.round(s.keywordCoverage * 100)}% keywords | ${s.latencyMs}ms | ${s.totalTokens} tokens | $${s.costUsd.toFixed(6)}`,
    );
    lines.push(`  ${result.output.replace(/\n/g, "\n  ")}`);
    lines.push("");
  }
  return lines.join("\n");
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const args = parseArgs(argv);
  const library = new PromptLibrary(new JsonFileStore(args.store));
  try {
    switch (args.command) {
      case "help":
      case "--help":
        console.log(HELP);
        return 0;
      case "seed":
        console.log(library.seedDemo() ? "Seeded demo prompts and demo models." : "Store already has data; nothing seeded.");
        return 0;
      case "add": {
        const prompt = library.createPrompt({
          name: flag(args, "name") ?? "",
          template: flag(args, "template") ?? "",
          ...(flag(args, "description") ? { description: flag(args, "description")! } : {}),
          tags: splitList(flag(args, "tags")),
        });
        console.log(`Created ${prompt.id} (v${prompt.version})`);
        return 0;
      }
      case "list": {
        const prompts = library.listPrompts({
          ...(flag(args, "tag") ? { tag: flag(args, "tag")! } : {}),
          ...(flag(args, "search") ? { search: flag(args, "search")! } : {}),
        });
        for (const p of prompts) console.log(`${p.id}  v${p.version}  [${p.tags.join(", ")}]  ${p.name}`);
        console.log(`${prompts.length} prompt(s)`);
        return 0;
      }
      case "show": {
        const prompt = library.getPrompt(args.positional[0] ?? "");
        console.log(JSON.stringify({ ...prompt, variables: extractVariables(prompt.template) }, null, 2));
        return 0;
      }
      case "update": {
        const prompt = library.updatePrompt(args.positional[0] ?? "", {
          ...(flag(args, "template") ? { template: flag(args, "template")! } : {}),
          ...(flag(args, "tags") ? { tags: splitList(flag(args, "tags")) } : {}),
          ...(flag(args, "note") ? { note: flag(args, "note")! } : {}),
        });
        console.log(`Updated ${prompt.id} to v${prompt.version}`);
        return 0;
      }
      case "delete":
        console.log(`Deleted ${library.deletePrompt(args.positional[0] ?? "").id}`);
        return 0;
      case "render":
        console.log(library.render(args.positional[0] ?? "", parseSets(args)));
        return 0;
      case "models":
        for (const m of library.listModels()) {
          console.log(`${m.id}  ${m.provider}  ${m.model}  style=${m.style}  in=$${m.inputPricePer1k}/1k out=$${m.outputPricePer1k}/1k${m.demo ? "  (demo)" : ""}`);
        }
        return 0;
      case "run": {
        const run = await library.run(args.positional[0] ?? "", {
          values: parseSets(args),
          ...(flag(args, "models") ? { modelIds: splitList(flag(args, "models")) } : {}),
          expectedKeywords: splitList(flag(args, "keywords")),
        });
        console.log(formatRun(run));
        return 0;
      }
      case "compare": {
        const { a, b, deltas } = library.compareRuns(args.positional[0] ?? "", args.positional[1] ?? "");
        console.log(`Compare ${a.id} (winner ${a.winnerModelId}) vs ${b.id} (winner ${b.winnerModelId})`);
        for (const d of deltas) console.log(`${d.modelId}: ${d.compositeA ?? "-"} -> ${d.compositeB ?? "-"} (delta ${d.delta ?? "-"})`);
        return 0;
      }
      case "history": {
        const runs = library.listRuns({ limit: Number(flag(args, "limit") ?? 20) });
        for (const run of runs) {
          console.log(`${run.id}  ${run.createdAt}  ${run.promptName} v${run.promptVersion}  winner=${run.winnerModelId ?? "none"}  models=${run.results.length}`);
        }
        console.log(`${runs.length} run(s)`);
        return 0;
      }
      case "export": {
        const run = library.getRun(args.positional[0] ?? "");
        const format = flag(args, "format") ?? "md";
        const content = format === "json" ? runToJson(run) : runToMarkdown(run);
        const out = flag(args, "out");
        if (out) {
          writeFileSync(out, content, "utf8");
          console.log(`Wrote ${out}`);
        } else {
          console.log(content);
        }
        return 0;
      }
      case "serve": {
        library.seedDemo();
        const port = Number(flag(args, "port") ?? 4173);
        await serveDashboard(library, port);
        console.log(`Dashboard at http://localhost:${port}`);
        return 0;
      }
      case "demo": {
        library.seedDemo();
        const run = await library.run("Product Launch Blurb (demo)", {
          values: { product: "FocusFlow", audience: "busy teams", problem: "scattered tasks", launch_date: "next Monday" },
          expectedKeywords: ["FocusFlow", "launch"],
        });
        console.log(formatRun(run));
        console.log("--- Markdown report ---");
        console.log(runToMarkdown(run));
        return 0;
      }
      default:
        console.error(`Unknown command: ${args.command}\n\n${HELP}`);
        return 1;
    }
  } catch (error) {
    console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}

const isDirectRun = process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].split("/").at(-1) ?? "");
if (isDirectRun && process.argv[1]?.includes("cli")) {
  main().then((code) => {
    if (!process.argv.includes("serve")) process.exit(code);
  });
}
