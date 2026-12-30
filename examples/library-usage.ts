import { JsonFileStore, PromptLibrary } from "../src/index.js";

const library = new PromptLibrary(new JsonFileStore("./data/store.json"));
library.seedDemo();

library.createPrompt({
  name: "Release Notes",
  template: "Write release notes for {{product}} version {{version}} highlighting {{highlight}}.",
  tags: ["writing", "product"],
});

const run = await library.run("Release Notes", {
  values: { product: "FocusFlow", version: "2.0", highlight: "faster search" },
  expectedKeywords: ["FocusFlow", "search"],
});

console.log(`Winner: ${run.winnerModelId}`);
for (const result of run.results) {
  console.log(`${result.modelName}: composite ${result.score.composite}, $${result.score.costUsd.toFixed(6)}`);
}
