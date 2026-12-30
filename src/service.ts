import { randomUUID } from "node:crypto";
import { providerFor, type HttpProviderOptions } from "./providers.js";
import { scoreOutput } from "./scoring.js";
import { DEMO_MODELS, DEMO_PROMPTS } from "./seed.js";
import type { Store } from "./store.js";
import { extractVariables, renderTemplate, slugify } from "./template.js";
import type {
  CreatePromptInput,
  ModelConfig,
  PromptRecord,
  RunRecord,
  RunResult,
  StoreData,
  UpdatePromptInput,
} from "./types.js";

export interface RunOptions {
  values?: Record<string, string>;
  modelIds?: string[];
  expectedKeywords?: string[];
}

export class PromptLibrary {
  private data: StoreData;

  constructor(
    private readonly store: Store,
    private readonly httpOptions: HttpProviderOptions = {},
  ) {
    this.data = store.load();
  }

  private persist(): void {
    this.store.save(this.data);
  }

  /** Seed demo prompts and models once. Returns true when seeding happened. */
  seedDemo(): boolean {
    if (this.data.prompts.length > 0 || this.data.models.length > 0) return false;
    this.data.models = structuredClone(DEMO_MODELS);
    for (const demo of DEMO_PROMPTS) this.createPrompt(demo);
    this.persist();
    return true;
  }

  // ---- Prompts -----------------------------------------------------------

  createPrompt(input: CreatePromptInput): PromptRecord {
    const name = input.name.trim();
    const template = input.template.trim();
    if (!name) throw new Error("Prompt name is required");
    if (!template) throw new Error("Prompt template is required");
    if (this.data.prompts.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
      throw new Error(`A prompt named "${name}" already exists`);
    }
    const now = new Date().toISOString();
    let id = slugify(name);
    if (this.data.prompts.some((p) => p.id === id)) id = `${id}-${randomUUID().slice(0, 6)}`;
    const record: PromptRecord = {
      id,
      name,
      description: input.description ?? "",
      template,
      tags: normalizeTags(input.tags ?? []),
      version: 1,
      versions: [{ version: 1, template, note: input.note ?? "Initial version", createdAt: now }],
      createdAt: now,
      updatedAt: now,
    };
    this.data.prompts.push(record);
    this.persist();
    return structuredClone(record);
  }

  getPrompt(idOrName: string): PromptRecord {
    const found =
      this.data.prompts.find((p) => p.id === idOrName) ??
      this.data.prompts.find((p) => p.name.toLowerCase() === idOrName.toLowerCase());
    if (!found) throw new Error(`Prompt not found: ${idOrName}`);
    return structuredClone(found);
  }

  listPrompts(filter: { tag?: string; search?: string } = {}): PromptRecord[] {
    let prompts = [...this.data.prompts];
    if (filter.tag) prompts = prompts.filter((p) => p.tags.includes(filter.tag!.toLowerCase()));
    if (filter.search) {
      const needle = filter.search.toLowerCase();
      prompts = prompts.filter(
        (p) =>
          p.name.toLowerCase().includes(needle) ||
          p.description.toLowerCase().includes(needle) ||
          p.template.toLowerCase().includes(needle),
      );
    }
    return prompts
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => structuredClone(p));
  }

  updatePrompt(idOrName: string, input: UpdatePromptInput): PromptRecord {
    const record = this.mustFind(idOrName);
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new Error("Prompt name is required");
      if (this.data.prompts.some((p) => p !== record && p.name.toLowerCase() === name.toLowerCase())) {
        throw new Error(`A prompt named "${name}" already exists`);
      }
      record.name = name;
    }
    if (input.description !== undefined) record.description = input.description;
    if (input.tags !== undefined) record.tags = normalizeTags(input.tags);
    if (input.template !== undefined && input.template.trim() !== record.template) {
      const template = input.template.trim();
      if (!template) throw new Error("Prompt template is required");
      record.template = template;
      record.version += 1;
      record.versions.push({
        version: record.version,
        template,
        note: input.note ?? `Version ${record.version}`,
        createdAt: new Date().toISOString(),
      });
    }
    record.updatedAt = new Date().toISOString();
    this.persist();
    return structuredClone(record);
  }

  deletePrompt(idOrName: string): PromptRecord {
    const record = this.mustFind(idOrName);
    this.data.prompts = this.data.prompts.filter((p) => p !== record);
    this.persist();
    return structuredClone(record);
  }

  duplicatePrompt(idOrName: string, newName?: string): PromptRecord {
    const source = this.mustFind(idOrName);
    return this.createPrompt({
      name: newName ?? `${source.name} copy`,
      description: source.description,
      template: source.template,
      tags: [...source.tags],
      note: `Copied from ${source.name} v${source.version}`,
    });
  }

  variablesOf(idOrName: string): string[] {
    return extractVariables(this.mustFind(idOrName).template).map((v) => v.name);
  }

  render(idOrName: string, values: Record<string, string> = {}, version?: number): string {
    const record = this.mustFind(idOrName);
    if (version === undefined) return renderTemplate(record.template, values);
    const historic = record.versions.find((v) => v.version === version);
    if (!historic) throw new Error(`Prompt "${record.name}" has no version ${version}`);
    return renderTemplate(historic.template, values);
  }

  private mustFind(idOrName: string): PromptRecord {
    const found =
      this.data.prompts.find((p) => p.id === idOrName) ??
      this.data.prompts.find((p) => p.name.toLowerCase() === idOrName.toLowerCase());
    if (!found) throw new Error(`Prompt not found: ${idOrName}`);
    return found;
  }

  // ---- Models ------------------------------------------------------------

  listModels(): ModelConfig[] {
    return this.data.models.map((m) => structuredClone(m));
  }

  addModel(model: ModelConfig): ModelConfig {
    if (this.data.models.some((m) => m.id === model.id)) throw new Error(`Model id already exists: ${model.id}`);
    if (model.inputPricePer1k < 0 || model.outputPricePer1k < 0) throw new Error("Model prices cannot be negative");
    this.data.models.push(structuredClone(model));
    this.persist();
    return structuredClone(model);
  }

  getModel(id: string): ModelConfig {
    const found = this.data.models.find((m) => m.id === id);
    if (!found) throw new Error(`Model not found: ${id}`);
    return structuredClone(found);
  }

  // ---- Runs --------------------------------------------------------------

  async run(idOrName: string, options: RunOptions = {}): Promise<RunRecord> {
    const prompt = this.mustFind(idOrName);
    const values = options.values ?? {};
    const renderedPrompt = renderTemplate(prompt.template, values);
    const models =
      options.modelIds && options.modelIds.length > 0
        ? options.modelIds.map((id) => this.getModel(id))
        : this.listModels();
    if (models.length === 0) throw new Error("No models configured; seed demo models or add one first");
    const expectedKeywords = options.expectedKeywords ?? [];

    const results: RunResult[] = await Promise.all(
      models.map(async (model): Promise<RunResult> => {
        const provider = providerFor(model, this.httpOptions);
        const response = await provider.complete(model, renderedPrompt);
        return {
          modelId: model.id,
          modelName: model.name,
          provider: model.provider,
          model: model.model,
          output: response.output,
          score: scoreOutput({
            renderedPrompt,
            output: response.output,
            expectedKeywords,
            latencyMs: response.latencyMs,
            model,
          }),
        };
      }),
    );
    results.sort((a, b) => b.score.composite - a.score.composite);

    const run: RunRecord = {
      id: `run-${randomUUID().slice(0, 8)}`,
      promptId: prompt.id,
      promptName: prompt.name,
      promptVersion: prompt.version,
      renderedPrompt,
      values: { ...values },
      expectedKeywords: [...expectedKeywords],
      results,
      winnerModelId: results[0]?.modelId ?? null,
      createdAt: new Date().toISOString(),
    };
    this.data.runs.push(run);
    this.persist();
    return structuredClone(run);
  }

  listRuns(filter: { promptId?: string; limit?: number } = {}): RunRecord[] {
    let runs = [...this.data.runs].reverse();
    if (filter.promptId) runs = runs.filter((r) => r.promptId === filter.promptId);
    if (filter.limit !== undefined) runs = runs.slice(0, filter.limit);
    return runs.map((r) => structuredClone(r));
  }

  getRun(id: string): RunRecord {
    const found = this.data.runs.find((r) => r.id === id);
    if (!found) throw new Error(`Run not found: ${id}`);
    return structuredClone(found);
  }

  /** Compare two runs of (usually) the same prompt: winner and score deltas per model. */
  compareRuns(runIdA: string, runIdB: string): {
    a: RunRecord;
    b: RunRecord;
    deltas: Array<{ modelId: string; compositeA: number | null; compositeB: number | null; delta: number | null }>;
  } {
    const a = this.getRun(runIdA);
    const b = this.getRun(runIdB);
    const modelIds = [...new Set([...a.results, ...b.results].map((r) => r.modelId))];
    const deltas = modelIds.map((modelId) => {
      const compositeA = a.results.find((r) => r.modelId === modelId)?.score.composite ?? null;
      const compositeB = b.results.find((r) => r.modelId === modelId)?.score.composite ?? null;
      return {
        modelId,
        compositeA,
        compositeB,
        delta: compositeA !== null && compositeB !== null ? Math.round((compositeB - compositeA) * 10) / 10 : null,
      };
    });
    return { a, b, deltas };
  }

  stats(): { prompts: number; models: number; runs: number; tags: string[] } {
    const tags = [...new Set(this.data.prompts.flatMap((p) => p.tags))].sort();
    return { prompts: this.data.prompts.length, models: this.data.models.length, runs: this.data.runs.length, tags };
  }
}

function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].sort();
}
