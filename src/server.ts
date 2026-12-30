import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { runToMarkdown } from "./report.js";
import type { PromptLibrary } from "./service.js";

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body, null, 2));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw === "" ? {} : (JSON.parse(raw) as Record<string, unknown>);
}

const DASHBOARD_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Prompt Library And Tester</title>
<style>
  body{font-family:system-ui,sans-serif;margin:0;background:#0f172a;color:#e2e8f0}
  header{padding:20px 28px;background:#1e293b} h1{margin:0;font-size:22px}
  main{padding:24px 28px;max-width:1200px;margin:auto}
  select,button,input{padding:9px 12px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#e2e8f0}
  button{background:#2563eb;border-color:#2563eb;cursor:pointer;font-weight:600}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;margin-top:20px}
  .card{background:#1e293b;border:1px solid #334155;border-radius:14px;padding:16px}
  .card.winner{border-color:#22c55e;box-shadow:0 0 0 1px #22c55e}
  .score{font-size:28px;font-weight:800} .meta{color:#94a3b8;font-size:13px;line-height:1.6}
  pre{white-space:pre-wrap;font:inherit;line-height:1.55}
  .badge{background:#14532d;color:#86efac;border-radius:999px;padding:2px 10px;font-size:12px}
</style></head><body>
<header><h1>Prompt Library And Tester</h1><p class="meta">Compare model outputs side by side. Demo models are labelled demo.</p></header>
<main>
  <label>Prompt <select id="prompt"></select></label>
  <label>Keywords <input id="keywords" placeholder="comma separated"></label>
  <button id="run">Run comparison</button>
  <p id="status" class="meta"></p>
  <div id="results" class="grid"></div>
</main>
<script>
const promptSelect = document.getElementById('prompt');
const results = document.getElementById('results');
const status = document.getElementById('status');
let prompts = [];
async function load() {
  prompts = await (await fetch('/api/prompts')).json();
  promptSelect.innerHTML = prompts.map(p => '<option value="' + p.id + '">' + p.name + ' (v' + p.version + ')</option>').join('');
  status.textContent = prompts.length + ' prompts loaded. Variables use defaults where defined; demo prompts may need values via the CLI.';
}
document.getElementById('run').onclick = async () => {
  const keywords = document.getElementById('keywords').value.split(',').map(s => s.trim()).filter(Boolean);
  status.textContent = 'Running...';
  const res = await fetch('/api/run', { method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ promptId: promptSelect.value, values: {}, expectedKeywords: keywords }) });
  const run = await res.json();
  if (!res.ok) { status.textContent = run.error || 'Run failed'; return; }
  status.textContent = 'Run ' + run.id + ' - winner: ' + run.winnerModelId;
  results.innerHTML = run.results.map(r =>
    '<article class="card' + (r.modelId === run.winnerModelId ? ' winner' : '') + '">' +
    '<h3>' + r.modelName + (r.modelId === run.winnerModelId ? ' <span class="badge">winner</span>' : '') + '</h3>' +
    '<div class="score">' + r.score.composite + '</div>' +
    '<p class="meta">' + r.score.outputWords + ' words - ' + Math.round(r.score.keywordCoverage*100) + '% keywords - ' +
    r.score.latencyMs + ' ms - ' + r.score.totalTokens + ' tokens - $' + r.score.costUsd.toFixed(6) + '</p>' +
    '<pre>' + r.output.replace(/</g,'&lt;') + '</pre></article>').join('');
};
load();
</script></body></html>`;

export function createDashboardServer(library: PromptLibrary): Server {
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (req.method === "GET" && url.pathname === "/") {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(DASHBOARD_HTML);
      } else if (req.method === "GET" && url.pathname === "/api/prompts") {
        sendJson(res, 200, library.listPrompts());
      } else if (req.method === "GET" && url.pathname === "/api/models") {
        sendJson(res, 200, library.listModels());
      } else if (req.method === "GET" && url.pathname === "/api/runs") {
        sendJson(res, 200, library.listRuns({ limit: 50 }));
      } else if (req.method === "GET" && url.pathname.startsWith("/api/runs/") && url.pathname.endsWith("/report.md")) {
        const id = url.pathname.split("/")[3]!;
        res.writeHead(200, { "Content-Type": "text/markdown; charset=utf-8" });
        res.end(runToMarkdown(library.getRun(id)));
      } else if (req.method === "POST" && url.pathname === "/api/run") {
        const body = await readJsonBody(req);
        const run = await library.run(String(body["promptId"] ?? ""), {
          values: (body["values"] as Record<string, string> | undefined) ?? {},
          ...(Array.isArray(body["modelIds"]) ? { modelIds: body["modelIds"] as string[] } : {}),
          expectedKeywords: Array.isArray(body["expectedKeywords"]) ? (body["expectedKeywords"] as string[]) : [],
        });
        sendJson(res, 201, run);
      } else {
        sendJson(res, 404, { error: "Not found" });
      }
    } catch (error) {
      sendJson(res, 400, { error: error instanceof Error ? error.message : String(error) });
    }
  });
}

export function serveDashboard(library: PromptLibrary, port: number): Promise<Server> {
  const server = createDashboardServer(library);
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}
