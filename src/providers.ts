import type { ModelConfig, Provider, ProviderResponse } from "./types.js";

/** Deterministic hash so demo outputs and latencies are stable across runs. */
export function hashString(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function keyPhrases(prompt: string): string[] {
  const words = prompt.replace(/[^A-Za-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 4);
  const unique = [...new Set(words)];
  // Proper nouns and longer words carry the subject; rank them first.
  return unique
    .map((word, index) => ({ word, score: (/^[A-Z]/.test(word) && index > 0 ? 8 : 0) + word.length }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((entry) => entry.word);
}

/**
 * Offline deterministic demo provider. Different styles produce visibly different
 * outputs so side-by-side comparison works with no network and no API key.
 * Clearly a simulation: it echoes the prompt's key terms in a styled template.
 */
export class DemoProvider implements Provider {
  async complete(model: ModelConfig, renderedPrompt: string): Promise<ProviderResponse> {
    const started = Date.now();
    const topics = keyPhrases(renderedPrompt);
    const focus = topics.slice(0, 3).join(", ") || "the request";
    const first = topics[0] ?? "this topic";
    let output: string;
    switch (model.style) {
      case "concise":
        output = `In short: focus on ${focus}. Start with ${first}, keep it simple, and measure the result before expanding.`;
        break;
      case "detailed":
        output =
          `Here is a thorough take on ${focus}. First, understand the goal behind ${first} and who it serves. ` +
          `Second, break the work into small steps, validate each step with real feedback, and watch for edge cases around ${topics[1] ?? "quality"}. ` +
          `Third, document decisions so the next person can follow the reasoning. Finally, review the outcome against the original goal, ` +
          `note what worked about ${topics[2] ?? "the approach"}, and iterate. A careful pass like this usually beats a rushed one, ` +
          `because small verified steps compound into a reliable result over time.`;
        break;
      case "bulleted":
        output = [
          `Key points on ${focus}:`,
          `- Start with ${first} and define success clearly`,
          `- Cover ${topics[1] ?? "the basics"} before adding extras`,
          `- Check ${topics[2] ?? "quality"} with a quick test`,
          `- Ship small, gather feedback, then improve`,
        ].join("\n");
        break;
      case "creative":
        output =
          `Imagine ${first} as a garden: plant the idea, water it with feedback, and prune anything that does not help it grow. ` +
          `That is how ${focus} turns from a rough sketch into something people actually love to use every day.`;
        break;
    }
    // Deterministic simulated latency, 30..420ms depending on style and prompt.
    const base = model.style === "detailed" ? 260 : model.style === "concise" ? 40 : 130;
    const latencyMs = base + (hashString(renderedPrompt + model.id) % 160);
    return { output, latencyMs: Math.max(latencyMs, Date.now() - started) };
  }
}

export interface HttpProviderOptions {
  fetchFn?: typeof fetch;
  env?: Record<string, string | undefined>;
}

/**
 * Optional OpenAI-compatible HTTP provider. Credentials come ONLY from environment
 * variables: PROMPT_TESTER_API_KEY, PROMPT_TESTER_BASE_URL (default https://api.openai.com/v1).
 * No key is ever hardcoded or stored.
 */
export class OpenAiCompatibleProvider implements Provider {
  private readonly fetchFn: typeof fetch;
  private readonly env: Record<string, string | undefined>;

  constructor(options: HttpProviderOptions = {}) {
    this.fetchFn = options.fetchFn ?? fetch;
    this.env = options.env ?? process.env;
  }

  async complete(model: ModelConfig, renderedPrompt: string): Promise<ProviderResponse> {
    const apiKey = this.env["PROMPT_TESTER_API_KEY"];
    if (!apiKey) {
      throw new Error("PROMPT_TESTER_API_KEY is not set; the HTTP provider needs it in the environment");
    }
    const baseUrl = (this.env["PROMPT_TESTER_BASE_URL"] ?? "https://api.openai.com/v1").replace(/\/$/, "");
    const started = Date.now();
    const response = await this.fetchFn(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: model.model,
        temperature: model.temperature,
        messages: [{ role: "user", content: renderedPrompt }],
      }),
    });
    if (!response.ok) {
      throw new Error(`Provider request failed with HTTP ${response.status}`);
    }
    const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const output = data.choices?.[0]?.message?.content ?? "";
    return { output, latencyMs: Date.now() - started };
  }
}

export function providerFor(model: ModelConfig, httpOptions: HttpProviderOptions = {}): Provider {
  return model.provider === "demo" ? new DemoProvider() : new OpenAiCompatibleProvider(httpOptions);
}
