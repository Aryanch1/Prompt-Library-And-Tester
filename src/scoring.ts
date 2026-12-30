import type { ModelConfig, Score } from "./types.js";

/** Rough token estimate used across the industry: about 4 characters per token. */
export function estimateTokens(text: string): number {
  if (text.length === 0) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
}

export function keywordCoverage(output: string, keywords: string[]): { coverage: number; matched: string[]; missing: string[] } {
  const lower = output.toLowerCase();
  const matched: string[] = [];
  const missing: string[] = [];
  for (const keyword of keywords) {
    if (lower.includes(keyword.toLowerCase())) matched.push(keyword);
    else missing.push(keyword);
  }
  return { coverage: keywords.length === 0 ? 1 : matched.length / keywords.length, matched, missing };
}

export function estimateCostUsd(model: ModelConfig, inputTokens: number, outputTokens: number): number {
  return (inputTokens / 1000) * model.inputPricePer1k + (outputTokens / 1000) * model.outputPricePer1k;
}

export interface ScoreInput {
  renderedPrompt: string;
  output: string;
  expectedKeywords: string[];
  latencyMs: number;
  model: ModelConfig;
}

/**
 * Composite 0..100: keyword coverage 50 points, substance (words, capped at 120) 25,
 * speed (full marks at <=50ms, zero at >=2000ms) 15, cost efficiency 10.
 */
export function scoreOutput(input: ScoreInput): Score {
  const inputTokens = estimateTokens(input.renderedPrompt);
  const outputTokens = estimateTokens(input.output);
  const words = countWords(input.output);
  const { coverage, matched, missing } = keywordCoverage(input.output, input.expectedKeywords);
  const costUsd = estimateCostUsd(input.model, inputTokens, outputTokens);

  const coveragePoints = coverage * 50;
  const substancePoints = Math.min(words / 120, 1) * 25;
  const speedPoints = Math.max(0, Math.min(1, (2000 - input.latencyMs) / 1950)) * 15;
  const costPoints = Math.max(0, Math.min(1, 1 - costUsd / 0.05)) * 10;
  const composite = Math.round((coveragePoints + substancePoints + speedPoints + costPoints) * 10) / 10;

  return {
    outputChars: input.output.length,
    outputWords: words,
    keywordCoverage: coverage,
    matchedKeywords: matched,
    missingKeywords: missing,
    latencyMs: input.latencyMs,
    inputTokens,
    outputTokens,
    totalTokens: inputTokens + outputTokens,
    costUsd,
    composite,
  };
}
