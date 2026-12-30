export type DemoStyle = "concise" | "detailed" | "bulleted" | "creative";
export type ProviderKind = "demo" | "openai-compatible";

export interface PromptVersion {
  version: number;
  template: string;
  note: string;
  createdAt: string;
}

export interface PromptRecord {
  id: string;
  name: string;
  description: string;
  template: string;
  tags: string[];
  version: number;
  versions: PromptVersion[];
  createdAt: string;
  updatedAt: string;
}

export interface CreatePromptInput {
  name: string;
  template: string;
  description?: string;
  tags?: string[];
  note?: string;
}

export interface UpdatePromptInput {
  name?: string;
  description?: string;
  template?: string;
  tags?: string[];
  note?: string;
}

export interface ModelConfig {
  id: string;
  name: string;
  provider: ProviderKind;
  model: string;
  style: DemoStyle;
  temperature: number;
  /** USD per 1,000 tokens. */
  inputPricePer1k: number;
  outputPricePer1k: number;
  demo: boolean;
}

export interface Score {
  outputChars: number;
  outputWords: number;
  keywordCoverage: number; // 0..1
  matchedKeywords: string[];
  missingKeywords: string[];
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  composite: number; // 0..100
}

export interface RunResult {
  modelId: string;
  modelName: string;
  provider: ProviderKind;
  model: string;
  output: string;
  score: Score;
}

export interface RunRecord {
  id: string;
  promptId: string;
  promptName: string;
  promptVersion: number;
  renderedPrompt: string;
  values: Record<string, string>;
  expectedKeywords: string[];
  results: RunResult[];
  winnerModelId: string | null;
  createdAt: string;
}

export interface StoreData {
  prompts: PromptRecord[];
  models: ModelConfig[];
  runs: RunRecord[];
}

export interface ProviderResponse {
  output: string;
  latencyMs: number;
}

export interface Provider {
  complete(model: ModelConfig, renderedPrompt: string): Promise<ProviderResponse>;
}
