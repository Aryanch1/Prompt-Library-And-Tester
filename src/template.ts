const VARIABLE_RE = /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)(?:\s*:\s*([^}]*?))?\s*\}\}/g;

export interface VariableSpec {
  name: string;
  defaultValue: string | null;
}

/** Extract unique variables in first-seen order. Supports {{var}} and {{var:default}}. */
export function extractVariables(template: string): VariableSpec[] {
  const seen = new Map<string, VariableSpec>();
  for (const match of template.matchAll(VARIABLE_RE)) {
    const name = match[1]!;
    if (!seen.has(name)) {
      seen.set(name, { name, defaultValue: match[2] !== undefined ? match[2].trim() : null });
    }
  }
  return [...seen.values()];
}

export class MissingVariablesError extends Error {
  readonly missing: string[];
  constructor(missing: string[]) {
    super(`Missing values for variables: ${missing.join(", ")}`);
    this.name = "MissingVariablesError";
    this.missing = missing;
  }
}

/** Render a template. Throws MissingVariablesError listing every unfilled variable. */
export function renderTemplate(template: string, values: Record<string, string>): string {
  const missing: string[] = [];
  for (const spec of extractVariables(template)) {
    if (values[spec.name] === undefined && spec.defaultValue === null) missing.push(spec.name);
  }
  if (missing.length > 0) throw new MissingVariablesError(missing);
  return template.replace(VARIABLE_RE, (_whole, name: string, fallback?: string) => {
    const value = values[name];
    if (value !== undefined) return value;
    return (fallback ?? "").trim();
  });
}

export function slugify(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || "prompt";
}
