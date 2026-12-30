import type { RunRecord } from "./types.js";

function money(value: number): string {
  return `$${value.toFixed(6)}`;
}

/** Markdown comparison report: summary table plus every output side by side as sections. */
export function runToMarkdown(run: RunRecord): string {
  const lines: string[] = [];
  lines.push(`# Prompt comparison: ${run.promptName} (v${run.promptVersion})`);
  lines.push("");
  lines.push(`- Run: ${run.id}`);
  lines.push(`- Created: ${run.createdAt}`);
  lines.push(`- Winner: ${run.winnerModelId ?? "none"}`);
  if (run.expectedKeywords.length > 0) lines.push(`- Expected keywords: ${run.expectedKeywords.join(", ")}`);
  lines.push("");
  lines.push("## Rendered prompt");
  lines.push("");
  lines.push("> " + run.renderedPrompt.replace(/\n/g, "\n> "));
  lines.push("");
  lines.push("## Scores");
  lines.push("");
  lines.push("| Model | Composite | Words | Keyword coverage | Latency (ms) | Tokens | Cost |");
  lines.push("| --- | ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const result of run.results) {
    const s = result.score;
    lines.push(
      `| ${result.modelName} | ${s.composite} | ${s.outputWords} | ${Math.round(s.keywordCoverage * 100)}% | ${s.latencyMs} | ${s.totalTokens} | ${money(s.costUsd)} |`,
    );
  }
  lines.push("");
  lines.push("## Outputs side by side");
  for (const result of run.results) {
    lines.push("");
    lines.push(`### ${result.modelName} (${result.model})`);
    lines.push("");
    lines.push(result.output);
    if (result.score.missingKeywords.length > 0) {
      lines.push("");
      lines.push(`Missing keywords: ${result.score.missingKeywords.join(", ")}`);
    }
  }
  lines.push("");
  return lines.join("\n");
}

export function runToJson(run: RunRecord): string {
  return JSON.stringify(run, null, 2) + "\n";
}
