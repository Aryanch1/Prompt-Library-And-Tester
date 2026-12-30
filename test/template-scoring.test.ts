import assert from "node:assert/strict";
import { test } from "node:test";
import { extractVariables, renderTemplate, slugify, MissingVariablesError } from "../src/template.js";
import { countWords, estimateCostUsd, estimateTokens, keywordCoverage, scoreOutput } from "../src/scoring.js";
import { DEMO_MODELS } from "../src/seed.js";

test("extractVariables finds variables in order, unique", () => {
  assert.deepEqual(extractVariables("Hi {{name}}, about {{topic}} and {{name}}").map((v) => v.name), ["name", "topic"]);
});
test("extractVariables reads defaults", () => {
  assert.deepEqual(extractVariables("Tone {{tone:upbeat}}"), [{ name: "tone", defaultValue: "upbeat" }]);
});
test("extractVariables ignores plain braces", () => {
  assert.deepEqual(extractVariables("no {vars} here"), []);
});
test("renderTemplate substitutes values", () => {
  assert.equal(renderTemplate("Hello {{name}}", { name: "Aryan" }), "Hello Aryan");
});
test("renderTemplate uses default when value absent", () => {
  assert.equal(renderTemplate("Tone {{tone:calm}}", {}), "Tone calm");
});
test("renderTemplate value beats default", () => {
  assert.equal(renderTemplate("Tone {{tone:calm}}", { tone: "bold" }), "Tone bold");
});
test("renderTemplate throws listing all missing", () => {
  assert.throws(() => renderTemplate("{{a}} {{b}}", { a: "1" }), (e: unknown) => {
    assert.ok(e instanceof MissingVariablesError);
    assert.deepEqual(e.missing, ["b"]);
    return true;
  });
});
test("renderTemplate handles spaces inside braces", () => {
  assert.equal(renderTemplate("Hi {{ name }}", { name: "Sam" }), "Hi Sam");
});
test("slugify normalizes names", () => {
  assert.equal(slugify("My Cool Prompt!"), "my-cool-prompt");
  assert.equal(slugify("!!!"), "prompt");
});
test("estimateTokens is chars/4 rounded up", () => {
  assert.equal(estimateTokens(""), 0);
  assert.equal(estimateTokens("abcd"), 1);
  assert.equal(estimateTokens("abcde"), 2);
});
test("countWords handles whitespace", () => {
  assert.equal(countWords("  one two\nthree "), 3);
  assert.equal(countWords(""), 0);
});
test("keywordCoverage is case-insensitive", () => {
  const r = keywordCoverage("FocusFlow helps Teams", ["focusflow", "teams", "missing"]);
  assert.equal(r.matched.length, 2);
  assert.deepEqual(r.missing, ["missing"]);
  assert.ok(Math.abs(r.coverage - 2 / 3) < 1e-9);
});
test("keywordCoverage with no keywords is full", () => {
  assert.equal(keywordCoverage("anything", []).coverage, 1);
});
test("estimateCostUsd uses per-1k pricing", () => {
  const model = { ...DEMO_MODELS[0]!, inputPricePer1k: 1, outputPricePer1k: 2 };
  assert.equal(estimateCostUsd(model, 1000, 500), 2);
});
test("scoreOutput composite within 0..100 and fields present", () => {
  const s = scoreOutput({
    renderedPrompt: "Write about FocusFlow for teams",
    output: "FocusFlow helps teams ship faster with clear tasks and calm planning every single day.",
    expectedKeywords: ["FocusFlow", "teams"],
    latencyMs: 100,
    model: DEMO_MODELS[0]!,
  });
  assert.ok(s.composite > 0 && s.composite <= 100);
  assert.equal(s.keywordCoverage, 1);
  assert.equal(s.totalTokens, s.inputTokens + s.outputTokens);
  assert.ok(s.costUsd > 0);
});
test("scoreOutput penalizes missing keywords", () => {
  const base = { renderedPrompt: "p", latencyMs: 100, model: DEMO_MODELS[0]! };
  const hit = scoreOutput({ ...base, output: "alpha beta gamma", expectedKeywords: ["alpha"] });
  const miss = scoreOutput({ ...base, output: "alpha beta gamma", expectedKeywords: ["zzz"] });
  assert.ok(hit.composite > miss.composite);
});
test("scoreOutput penalizes slow latency", () => {
  const base = { renderedPrompt: "p", output: "alpha beta", expectedKeywords: [] as string[], model: DEMO_MODELS[0]! };
  assert.ok(scoreOutput({ ...base, latencyMs: 40 }).composite > scoreOutput({ ...base, latencyMs: 1900 }).composite);
});
