import type { ModelConfig } from "./types.js";

/** Demo model configs, clearly labelled demo. Prices are illustrative per-1k-token rates. */
export const DEMO_MODELS: ModelConfig[] = [
  {
    id: "demo-concise",
    name: "Demo Concise (demo)",
    provider: "demo",
    model: "demo-concise-1",
    style: "concise",
    temperature: 0.3,
    inputPricePer1k: 0.0005,
    outputPricePer1k: 0.0015,
    demo: true,
  },
  {
    id: "demo-detailed",
    name: "Demo Detailed (demo)",
    provider: "demo",
    model: "demo-detailed-1",
    style: "detailed",
    temperature: 0.7,
    inputPricePer1k: 0.002,
    outputPricePer1k: 0.006,
    demo: true,
  },
  {
    id: "demo-bulleted",
    name: "Demo Bulleted (demo)",
    provider: "demo",
    model: "demo-bulleted-1",
    style: "bulleted",
    temperature: 0.5,
    inputPricePer1k: 0.001,
    outputPricePer1k: 0.003,
    demo: true,
  },
  {
    id: "demo-creative",
    name: "Demo Creative (demo)",
    provider: "demo",
    model: "demo-creative-1",
    style: "creative",
    temperature: 0.9,
    inputPricePer1k: 0.0015,
    outputPricePer1k: 0.0045,
    demo: true,
  },
];

export const DEMO_PROMPTS = [
  {
    name: "Product Launch Blurb (demo)",
    description: "Demo prompt: a short launch announcement for a product.",
    template:
      "Write a launch announcement for {{product}}, a tool that helps {{audience}} with {{problem}}. " +
      "Tone: {{tone:upbeat}}. Mention the launch date {{launch_date}}.",
    tags: ["demo", "marketing"],
  },
  {
    name: "Explain Like I Am New (demo)",
    description: "Demo prompt: explain a technical topic simply.",
    template: "Explain {{topic}} to a beginner who knows {{background}}. Use one everyday analogy and end with a next step.",
    tags: ["demo", "education"],
  },
  {
    name: "Code Review Checklist (demo)",
    description: "Demo prompt: review focus areas for a pull request.",
    template:
      "Review a {{language}} change that adds {{feature}}. List correctness, security and performance checks, " +
      "and flag anything risky for production.",
    tags: ["demo", "engineering"],
  },
];
