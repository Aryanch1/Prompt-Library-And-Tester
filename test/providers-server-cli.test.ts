import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { DemoProvider, OpenAiCompatibleProvider, hashString } from "../src/providers.js";
import { DEMO_MODELS } from "../src/seed.js";
import { createDashboardServer } from "../src/server.js";
import { PromptLibrary } from "../src/service.js";
import { MemoryStore } from "../src/store.js";
import { formatRun, parseArgs } from "../src/cli.js";

test("demo provider is deterministic", async () => {
  const provider = new DemoProvider();
  const a = await provider.complete(DEMO_MODELS[0]!, "Write about FocusFlow for busy teams");
  const b = await provider.complete(DEMO_MODELS[0]!, "Write about FocusFlow for busy teams");
  assert.deepEqual(a, b);
});
test("demo styles produce different outputs", async () => {
  const provider = new DemoProvider();
  const outputs = await Promise.all(DEMO_MODELS.map((m) => provider.complete(m, "Explain caching for beginners clearly")));
  assert.equal(new Set(outputs.map((o) => o.output)).size, 4);
  assert.ok(outputs[2]!.output.includes("- ")); // bulleted
  assert.ok(outputs[1]!.output.length > outputs[0]!.output.length); // detailed longer than concise
});
test("hashString is stable and input-sensitive", () => {
  assert.equal(hashString("abc"), hashString("abc"));
  assert.notEqual(hashString("abc"), hashString("abd"));
});
test("HTTP provider requires env key, never hardcoded", async () => {
  const provider = new OpenAiCompatibleProvider({ env: {} });
  const model = { ...DEMO_MODELS[0]!, provider: "openai-compatible" as const, demo: false };
  await assert.rejects(provider.complete(model, "hi"), /PROMPT_TESTER_API_KEY is not set/);
});
test("HTTP provider posts to OpenAI-compatible endpoint with env key", async () => {
  let seenUrl = "";
  let seenAuth = "";
  const fakeFetch = (async (url: string, init: RequestInit) => {
    seenUrl = String(url);
    seenAuth = (init.headers as Record<string, string>)["Authorization"] ?? "";
    return new Response(JSON.stringify({ choices: [{ message: { content: "hello from model" } }] }), { status: 200 });
  }) as typeof fetch;
  const provider = new OpenAiCompatibleProvider({
    fetchFn: fakeFetch,
    env: { PROMPT_TESTER_API_KEY: "test-key", PROMPT_TESTER_BASE_URL: "https://example.test/v1/" },
  });
  const model = { ...DEMO_MODELS[0]!, provider: "openai-compatible" as const, model: "some-model", demo: false };
  const result = await provider.complete(model, "hi");
  assert.equal(result.output, "hello from model");
  assert.equal(seenUrl, "https://example.test/v1/chat/completions");
  assert.equal(seenAuth, "Bearer test-key");
});
test("HTTP provider surfaces HTTP errors", async () => {
  const provider = new OpenAiCompatibleProvider({
    fetchFn: (async () => new Response("nope", { status: 500 })) as typeof fetch,
    env: { PROMPT_TESTER_API_KEY: "k" },
  });
  const model = { ...DEMO_MODELS[0]!, provider: "openai-compatible" as const, demo: false };
  await assert.rejects(provider.complete(model, "hi"), /HTTP 500/);
});
test("parseArgs handles store, command, flags, repeated set", () => {
  const args = parseArgs(["--store", "/tmp/s.json", "run", "my-prompt", "--set", "a=1", "--set", "b=2", "--keywords", "x,y"]);
  assert.equal(args.command, "run");
  assert.deepEqual(args.positional, ["my-prompt"]);
  assert.deepEqual(args.flags.get("set"), ["a=1", "b=2"]);
  assert.equal(args.flags.get("keywords")?.[0], "x,y");
});
test("formatRun prints winner and every model", async () => {
  const lib = new PromptLibrary(new MemoryStore());
  lib.seedDemo();
  const run = await lib.run("Explain Like I Am New (demo)", { values: { topic: "caching", background: "coding" } });
  const text = formatRun(run);
  assert.ok(text.includes("winner:"));
  for (const m of DEMO_MODELS) assert.ok(text.includes(m.name));
});

async function withServer(fn: (base: string) => Promise<void>): Promise<void> {
  const lib = new PromptLibrary(new MemoryStore());
  lib.seedDemo();
  const server = createDashboardServer(lib);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}`);
  } finally {
    server.close();
  }
}

test("dashboard serves HTML at /", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    assert.ok((await res.text()).includes("Prompt Library And Tester"));
  });
});
test("dashboard API lists prompts, models, runs", async () => {
  await withServer(async (base) => {
    assert.equal(((await (await fetch(`${base}/api/prompts`)).json()) as unknown[]).length, 3);
    assert.equal(((await (await fetch(`${base}/api/models`)).json()) as unknown[]).length, 4);
    assert.deepEqual(await (await fetch(`${base}/api/runs`)).json(), []);
  });
});
test("dashboard POST /api/run returns side-by-side results and report", async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        promptId: "explain-like-i-am-new-demo",
        values: { topic: "caching", background: "coding" },
        expectedKeywords: ["caching"],
      }),
    });
    assert.equal(res.status, 201);
    const run = (await res.json()) as { id: string; results: unknown[]; winnerModelId: string };
    assert.equal(run.results.length, 4);
    const report = await (await fetch(`${base}/api/runs/${run.id}/report.md`)).text();
    assert.ok(report.includes("## Outputs side by side"));
  });
});
test("dashboard returns 404 and 400 JSON errors", async () => {
  await withServer(async (base) => {
    assert.equal((await fetch(`${base}/nope`)).status, 404);
    const bad = await fetch(`${base}/api/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ promptId: "missing", values: {} }),
    });
    assert.equal(bad.status, 400);
  });
});
