import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PromptLibrary } from "../src/service.js";
import { JsonFileStore, MemoryStore } from "../src/store.js";
import { runToJson, runToMarkdown } from "../src/report.js";

function fresh(): PromptLibrary {
  return new PromptLibrary(new MemoryStore());
}

test("createPrompt assigns slug id, version 1, normalized tags", () => {
  const lib = fresh();
  const p = lib.createPrompt({ name: "Launch Post", template: "Announce {{product}}", tags: [" Marketing ", "marketing", "demo"] });
  assert.equal(p.id, "launch-post");
  assert.equal(p.version, 1);
  assert.deepEqual(p.tags, ["demo", "marketing"]);
  assert.equal(p.versions.length, 1);
});
test("createPrompt rejects duplicate names case-insensitively", () => {
  const lib = fresh();
  lib.createPrompt({ name: "One", template: "x" });
  assert.throws(() => lib.createPrompt({ name: "one", template: "y" }), /already exists/);
});
test("createPrompt rejects empty name/template", () => {
  const lib = fresh();
  assert.throws(() => lib.createPrompt({ name: " ", template: "x" }), /name is required/);
  assert.throws(() => lib.createPrompt({ name: "x", template: " " }), /template is required/);
});
test("getPrompt works by id and by name", () => {
  const lib = fresh();
  lib.createPrompt({ name: "My Prompt", template: "hi" });
  assert.equal(lib.getPrompt("my-prompt").name, "My Prompt");
  assert.equal(lib.getPrompt("my prompt").id, "my-prompt");
  assert.throws(() => lib.getPrompt("nope"), /not found/);
});
test("listPrompts filters by tag and search", () => {
  const lib = fresh();
  lib.createPrompt({ name: "Alpha", template: "about cats", tags: ["fun"] });
  lib.createPrompt({ name: "Beta", template: "about dogs", tags: ["work"] });
  assert.equal(lib.listPrompts({ tag: "fun" }).length, 1);
  assert.equal(lib.listPrompts({ search: "dogs" })[0]?.name, "Beta");
  assert.equal(lib.listPrompts().length, 2);
});
test("updatePrompt bumps version only when template changes", () => {
  const lib = fresh();
  lib.createPrompt({ name: "P", template: "v1 {{x}}" });
  assert.equal(lib.updatePrompt("P", { description: "d" }).version, 1);
  const updated = lib.updatePrompt("P", { template: "v2 {{x}} {{y}}", note: "added y" });
  assert.equal(updated.version, 2);
  assert.equal(updated.versions[1]?.note, "added y");
});
test("render supports historic versions", () => {
  const lib = fresh();
  lib.createPrompt({ name: "P", template: "old {{x}}" });
  lib.updatePrompt("P", { template: "new {{x}}" });
  assert.equal(lib.render("P", { x: "1" }), "new 1");
  assert.equal(lib.render("P", { x: "1" }, 1), "old 1");
  assert.throws(() => lib.render("P", { x: "1" }, 9), /no version 9/);
});
test("variablesOf lists template variables", () => {
  const lib = fresh();
  lib.createPrompt({ name: "P", template: "{{a}} {{b:default}}" });
  assert.deepEqual(lib.variablesOf("P"), ["a", "b"]);
});
test("deletePrompt removes and returns record", () => {
  const lib = fresh();
  lib.createPrompt({ name: "P", template: "x" });
  assert.equal(lib.deletePrompt("P").name, "P");
  assert.equal(lib.listPrompts().length, 0);
});
test("duplicatePrompt copies with new name", () => {
  const lib = fresh();
  lib.createPrompt({ name: "P", template: "x {{a}}", tags: ["t"] });
  const copy = lib.duplicatePrompt("P");
  assert.equal(copy.name, "P copy");
  assert.deepEqual(copy.tags, ["t"]);
});
test("seedDemo seeds once and labels demo", () => {
  const lib = fresh();
  assert.equal(lib.seedDemo(), true);
  assert.equal(lib.seedDemo(), false);
  assert.ok(lib.listModels().every((m) => m.demo && m.name.includes("demo")));
  assert.equal(lib.listPrompts().length, 3);
});
test("addModel rejects duplicate ids and negative prices", () => {
  const lib = fresh();
  lib.seedDemo();
  assert.throws(() => lib.addModel({ ...lib.listModels()[0]! }), /already exists/);
  assert.throws(
    () => lib.addModel({ ...lib.listModels()[0]!, id: "new", inputPricePer1k: -1 }),
    /negative/,
  );
});
test("run compares all demo models side by side, sorted, winner set", async () => {
  const lib = fresh();
  lib.seedDemo();
  const run = await lib.run("Product Launch Blurb (demo)", {
    values: { product: "FocusFlow", audience: "busy teams", problem: "scattered tasks", launch_date: "Monday" },
    expectedKeywords: ["FocusFlow"],
  });
  assert.equal(run.results.length, 4);
  assert.equal(run.winnerModelId, run.results[0]?.modelId);
  for (let i = 1; i < run.results.length; i++) {
    assert.ok(run.results[i - 1]!.score.composite >= run.results[i]!.score.composite);
  }
  assert.ok(run.renderedPrompt.includes("FocusFlow"));
});
test("run with modelIds subset only runs those", async () => {
  const lib = fresh();
  lib.seedDemo();
  const run = await lib.run("Explain Like I Am New (demo)", {
    values: { topic: "caching", background: "basic coding" },
    modelIds: ["demo-concise", "demo-bulleted"],
  });
  assert.deepEqual(run.results.map((r) => r.modelId).sort(), ["demo-bulleted", "demo-concise"]);
});
test("run rejects unknown model and missing variables", async () => {
  const lib = fresh();
  lib.seedDemo();
  await assert.rejects(lib.run("Explain Like I Am New (demo)", { values: { topic: "x", background: "y" }, modelIds: ["nope"] }), /Model not found/);
  await assert.rejects(lib.run("Explain Like I Am New (demo)", { values: {} }), /Missing values/);
});
test("run history persists and lists newest first with limit", async () => {
  const lib = fresh();
  lib.seedDemo();
  await lib.run("Explain Like I Am New (demo)", { values: { topic: "a", background: "b" } });
  await lib.run("Explain Like I Am New (demo)", { values: { topic: "c", background: "d" } });
  assert.equal(lib.listRuns().length, 2);
  assert.equal(lib.listRuns({ limit: 1 }).length, 1);
  assert.equal(lib.listRuns({ promptId: "explain-like-i-am-new-demo" }).length, 2);
});
test("compareRuns reports per-model deltas", async () => {
  const lib = fresh();
  lib.seedDemo();
  const a = await lib.run("Explain Like I Am New (demo)", { values: { topic: "caching", background: "coding" } });
  const b = await lib.run("Explain Like I Am New (demo)", { values: { topic: "queues", background: "coding" } });
  const { deltas } = lib.compareRuns(a.id, b.id);
  assert.equal(deltas.length, 4);
  assert.ok(deltas.every((d) => d.delta !== null));
});
test("markdown report has table, outputs, winner", async () => {
  const lib = fresh();
  lib.seedDemo();
  const run = await lib.run("Explain Like I Am New (demo)", {
    values: { topic: "caching", background: "coding" },
    expectedKeywords: ["caching"],
  });
  const md = runToMarkdown(run);
  assert.ok(md.includes("| Model | Composite |"));
  assert.ok(md.includes("## Outputs side by side"));
  assert.ok(md.includes(run.winnerModelId!));
  assert.equal(JSON.parse(runToJson(run)).id, run.id);
});
test("JsonFileStore round-trips through disk atomically", async () => {
  const dir = mkdtempSync(join(tmpdir(), "plt-"));
  const path = join(dir, "nested", "store.json");
  const lib = new PromptLibrary(new JsonFileStore(path));
  lib.seedDemo();
  await lib.run("Explain Like I Am New (demo)", { values: { topic: "caching", background: "coding" } });
  const reopened = new PromptLibrary(new JsonFileStore(path));
  assert.equal(reopened.stats().prompts, 3);
  assert.equal(reopened.stats().runs, 1);
  assert.ok(readFileSync(path, "utf8").includes("demo-concise"));
});
test("stats reports counts and tags", () => {
  const lib = fresh();
  lib.seedDemo();
  const stats = lib.stats();
  assert.equal(stats.models, 4);
  assert.ok(stats.tags.includes("demo"));
});
