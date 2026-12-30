import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { StoreData } from "./types.js";

export interface Store {
  load(): StoreData;
  save(data: StoreData): void;
}

export function emptyStore(): StoreData {
  return { prompts: [], models: [], runs: [] };
}

/** JSON file store with atomic writes (write temp file, then rename). */
export class JsonFileStore implements Store {
  constructor(private readonly path: string) {}

  load(): StoreData {
    if (!existsSync(this.path)) return emptyStore();
    const raw = readFileSync(this.path, "utf8").trim();
    if (raw === "") return emptyStore();
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      prompts: parsed.prompts ?? [],
      models: parsed.models ?? [],
      runs: parsed.runs ?? [],
    };
  }

  save(data: StoreData): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
    renameSync(tmp, this.path);
  }
}

/** In-memory store, handy for tests and embedding. */
export class MemoryStore implements Store {
  private data: StoreData;
  constructor(initial: StoreData = emptyStore()) {
    this.data = structuredClone(initial);
  }
  load(): StoreData {
    return structuredClone(this.data);
  }
  save(data: StoreData): void {
    this.data = structuredClone(data);
  }
}
