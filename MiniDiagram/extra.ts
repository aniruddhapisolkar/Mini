// MiniDiagram — additional diagram types: parsers and SVG renderers.
// Covers the Mermaid families that are not flowcharts/sequence/pie/gantt/state/ER/class.

export interface ExtraDiagram {
  kind: "diagram";
  version: 1;
  diagramType: string;
  direction: "TD";
  layout: string;
  nodes: unknown[];
  edges: unknown[];
  subgraphs: unknown[];
  extra: { type: string; data: Record<string, unknown> };
}

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const lines = (src: string): string[] => src.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
const svgOpen = (w: number, h: number, title?: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="mini-diagram" role="img"${title ? ` aria-label="${esc(title)}"` : ""}>`
  + `<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor"/></marker></defs>`;
const text = (x: number, y: number, s: string, size = 12, anchor = "middle"): string =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" fill="currentColor">${esc(s)}</text>`;

// ---------- shared box/link rendering ----------

interface Box { id: string; label: string; sub?: string; kind?: string; x: number; y: number; w: number; h: number; shape?: "rect" | "ellipse" | "actor" }
interface Link { from: string; to: string; label?: string }

function grid(boxes: Box[], cols: number, w = 150, h = 46, gx = 40, gy = 40, ox = 30, oy = 40): void {
  boxes.forEach((b, i) => {
    b.w = w; b.h = h;
    b.x = ox + (i % cols) * (w + gx);
    b.y = oy + Math.floor(i / cols) * (h + gy);
  });
}

function renderBoxes(boxes: Box[], links: Link[], title?: string, lanes?: Array<{ name: string; y: number; h: number }>): string {
  let maxX = 0;
  let maxY = 0;
  for (const b of boxes) { maxX = Math.max(maxX, b.x + b.w); maxY = Math.max(maxY, b.y + b.h); }
  const W = Math.max(320, maxX + 40);
  const H = Math.max(200, maxY + 40);
  const out = [svgOpen(W, H, title)];
  if (title) out.push(text(W / 2, 20, title, 14));
  for (const lane of lanes ?? []) {
    out.push(`<rect x="10" y="${lane.y}" width="${W - 20}" height="${lane.h}" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="4,3"/>`);
    out.push(text(24, lane.y + 16, lane.name, 11, "start"));
  }
  const byId = new Map(boxes.map(b => [b.id, b]));
  for (const l of links) {
    const a = byId.get(l.from);
    const b = byId.get(l.to);
    if (!a || !b) continue;
    const ax = a.x + a.w / 2;
    const ay = a.y + a.h;
    const bx = b.x + b.w / 2;
    const by = b.y;
    out.push(`<line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="currentColor" stroke-width="1.5" marker-end="url(#arrow)"/>`);
    if (l.label) out.push(text((ax + bx) / 2, (ay + by) / 2 - 4, l.label, 10));
  }
  for (const b of boxes) {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    if (b.shape === "ellipse") {
      out.push(`<ellipse cx="${cx}" cy="${cy}" rx="${b.w / 2}" ry="${b.h / 2}" fill="none" stroke="currentColor" stroke-width="1.5"/>`);
    } else if (b.shape === "actor") {
      out.push(`<circle cx="${cx}" cy="${b.y + 10}" r="8" fill="none" stroke="currentColor" stroke-width="1.5"/>`);
      out.push(`<line x1="${cx}" y1="${b.y + 18}" x2="${cx}" y2="${b.y + 34}" stroke="currentColor" stroke-width="1.5"/>`);
      out.push(`<line x1="${cx - 12}" y1="${b.y + 24}" x2="${cx + 12}" y2="${b.y + 24}" stroke="currentColor" stroke-width="1.5"/>`);
      out.push(`<line x1="${cx}" y1="${b.y + 34}" x2="${cx - 10}" y2="${b.y + 46}" stroke="currentColor" stroke-width="1.5"/>`);
      out.push(`<line x1="${cx}" y1="${b.y + 34}" x2="${cx + 10}" y2="${b.y + 46}" stroke="currentColor" stroke-width="1.5"/>`);
    } else {
      out.push(`<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="4" fill="none" stroke="currentColor" stroke-width="1.5"/>`);
    }
    if (b.kind) out.push(text(cx, b.y + 14, b.kind, 9));
    out.push(text(cx, b.sub ? cy : cy + 4, b.label, 12));
    if (b.sub) out.push(text(cx, cy + 14, b.sub, 9));
  }
  out.push("</svg>");
  return out.join("");
}

// ---------- parsers ----------

function parseGitGraph(src: string): ExtraDiagram["extra"]["data"] {
  const commits: Array<{ id: string; branch: string; tag?: string; merge?: string }> = [];
  const branches: string[] = ["main"];
  let current = "main";
  let n = 0;
  for (const line of lines(src)) {
    if (/^gitGraph\b/i.test(line)) continue;
    let m = line.match(/^branch\s+(\S+)/i);
    if (m) { if (!branches.includes(m[1]!)) branches.push(m[1]!); current = m[1]!; continue; }
    m = line.match(/^checkout\s+(\S+)/i);
    if (m) { if (!branches.includes(m[1]!)) branches.push(m[1]!); current = m[1]!; continue; }
    m = line.match(/^merge\s+(\S+)(.*)$/i);
    if (m) {
      const tag = /tag:"([^"]+)"/.exec(m[2] ?? "")?.[1];
      commits.push({ id: `c${n++}`, branch: current, ...(tag ? { tag } : {}), merge: m[1]! });
      continue;
    }
    m = line.match(/^commit(.*)$/i);
    if (m) {
      const rest = m[1] ?? "";
      const tag = /tag:"([^"]+)"/.exec(rest)?.[1];
      const id = /id:"([^"]+)"/.exec(rest)?.[1] ?? `c${n++}`;
      commits.push({ id, branch: current, ...(tag ? { tag } : {}) });
    }
  }
  return { commits, branches };
}

function parseJourney(src: string): ExtraDiagram["extra"]["data"] {
  const sections: Array<{ name: string; tasks: Array<{ name: string; score: number; actors: string[] }> }> = [];
  let title = "";
  let current: (typeof sections)[number] | null = null;
  for (const line of lines(src)) {
    if (/^journey\b/i.test(line)) continue;
    const tm = line.match(/^title\s+(.+)$/i);
    if (tm) { title = tm[1]!.trim(); continue; }
    const sm = line.match(/^section\s+(.+)$/i);
    if (sm) { current = { name: sm[1]!.trim(), tasks: [] }; sections.push(current); continue; }
    const m = line.match(/^(.+?)\s*:\s*(\d+)\s*(?::\s*(.*))?$/);
    if (m && current) {
      current.tasks.push({
        name: m[1]!.trim(),
        score: Number(m[2]),
        actors: (m[3] ?? "").split(",").map(s => s.trim()).filter(Boolean),
      });
    }
  }
  return { title, sections };
}

function parseTimeline(src: string): ExtraDiagram["extra"]["data"] {
  const periods: Array<{ label: string; events: string[] }> = [];
  let title = "";
  for (const line of lines(src)) {
    if (/^timeline\b/i.test(line)) continue;
    const tm = line.match(/^title\s+(.+)$/i);
    if (tm) { title = tm[1]!.trim(); continue; }
    const m = line.match(/^([^:]+?)\s*:\s*(.+)$/);
    if (m) periods.push({ label: m[1]!.trim(), events: m[2]!.split(":").map(s => s.trim()).filter(Boolean) });
  }
  return { title, periods };
}

function parseKanban(src: string): ExtraDiagram["extra"]["data"] {
  const columns: Array<{ title: string; cards: string[] }> = [];
  let current: (typeof columns)[number] | null = null;
  for (const line of lines(src)) {
    if (/^kanban\b/i.test(line)) continue;
    const card = line.match(/^\[(.+)\]$/);
    if (card && current) { current.cards.push(card[1]!.trim()); continue; }
    current = { title: line.replace(/^section\s+/i, "").trim(), cards: [] };
    columns.push(current);
  }
  return { columns: columns.filter(c => c.cards.length || c.title) };
}

function parseQuadrant(src: string): ExtraDiagram["extra"]["data"] {
  let title = "";
  const xAxis: string[] = [];
  const yAxis: string[] = [];
  const quadrants: string[] = [];
  const points: Array<{ label: string; x: number; y: number }> = [];
  for (const line of lines(src)) {
    if (/^quadrantChart\b/i.test(line)) continue;
    const tm = line.match(/^title\s+(.+)$/i);
    if (tm) { title = tm[1]!.trim(); continue; }
    const xm = line.match(/^x-axis\s+(.+?)\s*-->\s*(.+)$/i);
    if (xm) { xAxis.push(xm[1]!.trim(), xm[2]!.trim()); continue; }
    const ym = line.match(/^y-axis\s+(.+?)\s*-->\s*(.+)$/i);
    if (ym) { yAxis.push(ym[1]!.trim(), ym[2]!.trim()); continue; }
    const qm = line.match(/^quadrant-(\d)\s+(.+)$/i);
    if (qm) { quadrants[Number(qm[1]) - 1] = qm[2]!.trim(); continue; }
    const pm = line.match(/^(.+?)\s*:\s*\[\s*([\d.]+)\s*,\s*([\d.]+)\s*\]$/);
    if (pm) points.push({ label: pm[1]!.trim(), x: Number(pm[2]), y: Number(pm[3]) });
  }
  return { title, xAxis, yAxis, quadrants, points };
}

function parseSankey(src: string): ExtraDiagram["extra"]["data"] {
  const links: Array<{ source: string; target: string; value: number }> = [];
  for (const line of lines(src)) {
    if (/^sankey/i.test(line)) continue;
    const m = line.match(/^([^,]+),([^,]+),([\d.]+)$/);
    if (m) links.push({ source: m[1]!.trim(), target: m[2]!.trim(), value: Number(m[3]) });
  }
  return { links };
}

function parseTreemap(src: string): ExtraDiagram["extra"]["data"] {
  const items: Array<{ name: string; value: number }> = [];
  for (const line of lines(src)) {
    if (/^treemap/i.test(line)) continue;
    const m = line.match(/^"?([^":]+)"?\s*:\s*([\d.]+)$/);
    if (m) items.push({ name: m[1]!.trim(), value: Number(m[2]) });
  }
  return { items };
}

function parseXY(src: string): ExtraDiagram["extra"]["data"] {
  let title = "";
  let xLabels: string[] = [];
  let yLabel = "";
  let yRange: [number, number] = [0, 1];
  const bars: number[] = [];
  const lineSeries: number[] = [];
  for (const line of lines(src)) {
    if (/^xychart/i.test(line)) continue;
    const tm = line.match(/^title\s+"?([^"]+)"?$/i);
    if (tm) { title = tm[1]!.trim(); continue; }
    const xm = line.match(/^x-axis\s+\[([^\]]*)\]/i);
    if (xm) { xLabels = xm[1]!.split(",").map(s => s.trim()).filter(Boolean); continue; }
    const ym = line.match(/^y-axis\s+"?([^"\d]*)"?\s*([\d.]+)?\s*-->\s*([\d.]+)?/i);
    if (ym) {
      yLabel = ym[1]!.trim();
      yRange = [Number(ym[2] ?? 0), Number(ym[3] ?? 1)];
      continue;
    }
    const bm = line.match(/^bar\s+\[([^\]]*)\]/i);
    if (bm) { bars.push(...bm[1]!.split(",").map(Number)); continue; }
    const lm = line.match(/^line\s+\[([^\]]*)\]/i);
    if (lm) lineSeries.push(...lm[1]!.split(",").map(Number));
  }
  return { title, xLabels, yLabel, yRange, bars, lineSeries };
}

function parseBlock(src: string): ExtraDiagram["extra"]["data"] {
  let columns = 3;
  const blocks = new Map<string, { id: string; label: string }>();
  const links: Link[] = [];
  for (const line of lines(src)) {
    if (/^block/i.test(line)) continue;
    const cm = line.match(/^columns\s+(\d+)/i);
    if (cm) { columns = Number(cm[1]); continue; }
    const em = line.match(/^(\w+)\s*(?:-->|->|--)\s*(\w+)(?:\s*\[([^\]]*)\])?$/);
    if (em) { links.push({ from: em[1]!, to: em[2]!, ...(em[3] ? { label: em[3] } : {}) }); continue; }
    for (const tok of line.split(/\s+/)) {
      const m = tok.match(/^(\w+)(?:\["?([^"\]]*)"?\])?$/);
      if (m) blocks.set(m[1]!, { id: m[1]!, label: m[2] ?? m[1]! });
    }
  }
  return { blocks: [...blocks.values()], links, columns };
}

function parseC4(src: string): ExtraDiagram["extra"]["data"] {
  const elements: Array<{ id: string; kind: string; label: string; sub?: string }> = [];
  const links: Link[] = [];
  let title = "";
  for (const line of lines(src)) {
    if (/^C4\w*/i.test(line)) continue;
    const tm = line.match(/^title\s+(.+)$/i);
    if (tm) { title = tm[1]!.trim(); continue; }
    const em = line.match(/^(?!Rel\b|BiRel\b)(\w+)\(\s*([^,]+)\s*,\s*"([^"]*)"(?:\s*,\s*"([^"]*)")?/i);
    if (em) { elements.push({ id: em[2]!.trim(), kind: em[1]!, label: em[3]!, ...(em[4] ? { sub: em[4] } : {}) }); continue; }
    const rm = line.match(/^(?:Rel|BiRel)\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*"([^"]*)"/i);
    if (rm) links.push({ from: rm[1]!.trim(), to: rm[2]!.trim(), label: rm[3]! });
  }
  return { title, elements, links };
}

function parseRequirement(src: string): ExtraDiagram["extra"]["data"] {
  const requirements: Array<{ name: string; id?: string; text?: string; risk?: string; verify?: string; kind: string }> = [];
  const elements: Array<{ name: string; type?: string }> = [];
  const links: Link[] = [];
  let current: { name: string; id?: string; text?: string; risk?: string; verify?: string; kind: string } | null = null;
  let currentElement: { name: string; type?: string } | null = null;
  for (const line of lines(src)) {
    if (/^requirementDiagram\b/i.test(line)) continue;
    const rm = line.match(/^(requirement|functionalRequirement|interfaceRequirement|performanceRequirement|physicalRequirement|designConstraint)\s+(\w+)\s*\{/i);
    if (rm) { current = { name: rm[2]!, kind: rm[1]! }; requirements.push(current); continue; }
    const em = line.match(/^element\s+(\w+)\s*\{/i);
    if (em) { currentElement = { name: em[1]! }; elements.push(currentElement); continue; }
    if (line === "}") { current = null; currentElement = null; continue; }
    const kv = line.match(/^(\w+)\s*:\s*(.+)$/);
    if (kv) {
      const key = kv[1]!.toLowerCase();
      const value = kv[2]!.trim();
      if (current && ["id", "text", "risk", "verifymethod"].includes(key)) {
        if (key === "id") current.id = value;
        else if (key === "text") current.text = value;
        else if (key === "risk") current.risk = value;
        else current.verify = value;
      } else if (currentElement && key === "type") currentElement.type = value;
      continue;
    }
    const lm = line.match(/^(\w+)\s*-\s*(\w+)\s*->\s*(\w+)$/);
    if (lm) links.push({ from: lm[1]!, to: lm[3]!, label: lm[2]! });
  }
  return { requirements, elements, links };
}

function parseActivity(src: string): ExtraDiagram["extra"]["data"] {
  const lanes: Array<{ name: string; steps: string[] }> = [];
  const links: Link[] = [];
  let current: (typeof lanes)[number] | null = null;
  for (const line of lines(src)) {
    if (/^(activityDiagram|activity|swimlane)\b/i.test(line)) continue;
    const lm = line.match(/^lane\s+(.+)$/i);
    if (lm) { current = { name: lm[1]!.trim(), steps: [] }; lanes.push(current); continue; }
    const em = line.match(/^(\w+)\s*(?:-->|->)\s*(\w+)(?:\s*:\s*(.+))?$/);
    if (em) { links.push({ from: em[1]!, to: em[2]!, ...(em[3] ? { label: em[3] } : {}) }); continue; }
    if (current) current.steps.push(line.replace(/^\[|\]$/g, "").trim());
  }
  return { lanes, links };
}

function parseUseCase(src: string): ExtraDiagram["extra"]["data"] {
  const actors: string[] = [];
  const cases: string[] = [];
  const links: Link[] = [];
  for (const line of lines(src)) {
    if (/^useCase/i.test(line)) continue;
    const am = line.match(/^actor\s+(.+)$/i);
    if (am) { actors.push(am[1]!.trim()); continue; }
    const cm = line.match(/^\((.+)\)$/);
    if (cm) { cases.push(cm[1]!.trim()); continue; }
    const lm = line.match(/^(.+?)\s*(?:-->|->|--)\s*(.+?)(?:\s*:\s*(.+))?$/);
    if (lm) links.push({ from: lm[1]!.replace(/[()]/g, "").trim(), to: lm[2]!.replace(/[()]/g, "").trim(), ...(lm[3] ? { label: lm[3] } : {}) });
  }
  return { actors, cases, links };
}

function parseNetwork(src: string): ExtraDiagram["extra"]["data"] {
  const nodes = new Map<string, string>();
  const links: Link[] = [];
  for (const line of lines(src)) {
    if (/^network\b/i.test(line)) continue;
    const parts = line.split(/\s*(?:--|->)\s*/);
    for (let i = 0; i < parts.length; i++) {
      const m = parts[i]!.match(/^(\w+)(?:\[([^\]]*)\])?$/);
      if (m) nodes.set(m[1]!, m[2] ?? m[1]!);
      if (i > 0) {
        const prev = parts[i - 1]!.match(/^(\w+)/);
        if (prev && m) links.push({ from: prev[1]!, to: m[1]! });
      }
    }
  }
  return { nodes: [...nodes.entries()].map(([id, label]) => ({ id, label })), links };
}

function parseVenn(src: string): ExtraDiagram["extra"]["data"] {
  const circles: string[] = [];
  const overlaps: Array<{ sets: string[]; label: string }> = [];
  for (const line of lines(src)) {
    if (/^venn\b/i.test(line)) continue;
    const om = line.match(/^([\w\s&]+?)\s+"([^"]*)"$/);
    if (!om) continue;
    const sets = om[1]!.split("&").map(s => s.trim()).filter(Boolean);
    if (sets.length > 1) overlaps.push({ sets, label: om[2]! });
    else circles.push(om[2]!);
  }
  return { circles, overlaps };
}

function parseWardley(src: string): ExtraDiagram["extra"]["data"] {
  const components: Array<{ name: string; x: number; y: number }> = [];
  const links: Link[] = [];
  let title = "";
  for (const line of lines(src)) {
    if (/^wardley\b/i.test(line)) continue;
    const tm = line.match(/^title\s+(.+)$/i);
    if (tm) { title = tm[1]!.trim(); continue; }
    const cm = line.match(/^component\s+(\w+)\s*\[\s*([\d.]+)\s*,\s*([\d.]+)\s*\]$/i);
    if (cm) { components.push({ name: cm[1]!, x: Number(cm[2]), y: Number(cm[3]) }); continue; }
    const am = line.match(/^anchor\s+(\w+)/i);
    if (am) { components.push({ name: am[1]!, x: 0.5, y: 1 }); continue; }
    const linkMatch = /^(\w+)\s*(?:->|-->)\s*(\w+)/.exec(line);
    const from = linkMatch?.[1] ?? "";
    const to = linkMatch?.[2] ?? "";
    if (from && to) links.push({ from, to });
  }
  return { title, components, links };
}

function parseArchitecture(src: string): ExtraDiagram["extra"]["data"] {
  const groups: Array<{ id: string; label: string }> = [];
  const services: Array<{ id: string; label: string; group?: string; kind?: string }> = [];
  const links: Link[] = [];
  for (const line of lines(src)) {
    if (/^architecture/i.test(line)) continue;
    const gm = line.match(/^group\s+(\w+)(?:\([^)]*\))?(?:\[([^\]]*)\])?/i);
    if (gm) { groups.push({ id: gm[1]!, label: gm[2] ?? gm[1]! }); continue; }
    const sm = line.match(/^service\s+(\w+)(?:\(([^)]*)\))?(?:\[([^\]]*)\])?(?:\s+in\s+(\w+))?/i);
    if (sm) {
      services.push({ id: sm[1]!, ...(sm[2] ? { kind: sm[2] } : {}), label: sm[3] ?? sm[1]!, ...(sm[4] ? { group: sm[4] } : {}) });
      continue;
    }
    const lm = line.match(/^(\w+)(?::\w+)?\s*(?:--|->|<--)\s*(?:\w+:)?(\w+)/);
    if (lm) links.push({ from: lm[1]!, to: lm[2]! });
  }
  return { groups, services, links };
}

function parseDependency(src: string): ExtraDiagram["extra"]["data"] {
  const nodes = new Map<string, string>();
  const links: Link[] = [];
  for (const line of lines(src)) {
    if (/^dependency/i.test(line)) continue;
    const m = line.match(/^(.+?)\s*(?:-->|->|-\.->)\s*(.+?)(?:\s*:\s*(.+))?$/);
    if (!m) { nodes.set(line, line); continue; }
    const from = m[1]!.trim();
    const to = m[2]!.trim();
    nodes.set(from, from);
    nodes.set(to, to);
    links.push({ from, to, ...(m[3] ? { label: m[3] } : {}) });
  }
  return { nodes: [...nodes.keys()].map(id => ({ id, label: id })), links };
}

const PARSERS: Record<string, (src: string) => ExtraDiagram["extra"]["data"]> = {
  gitGraph: parseGitGraph,
  journey: parseJourney,
  timeline: parseTimeline,
  kanban: parseKanban,
  quadrantChart: parseQuadrant,
  "sankey-beta": parseSankey,
  sankey: parseSankey,
  "treemap-beta": parseTreemap,
  treemap: parseTreemap,
  "xychart-beta": parseXY,
  xychart: parseXY,
  "block-beta": parseBlock,
  block: parseBlock,
  C4Context: parseC4,
  C4Container: parseC4,
  C4Component: parseC4,
  C4Dynamic: parseC4,
  C4Deployment: parseC4,
  requirementDiagram: parseRequirement,
  activityDiagram: parseActivity,
  activity: parseActivity,
  swimlane: parseActivity,
  useCaseDiagram: parseUseCase,
  useCase: parseUseCase,
  network: parseNetwork,
  venn: parseVenn,
  wardley: parseWardley,
  "architecture-beta": parseArchitecture,
  architecture: parseArchitecture,
  dependencyGraph: parseDependency,
  dependency: parseDependency,
};

export function parseExtra(source: string): ExtraDiagram | null {
  const first = source.trim().split(/\r?\n/)[0]?.trim() ?? "";
  const head = first.split(/\s+/)[0] ?? "";
  const parser = PARSERS[head];
  if (!parser) return null;
  const data = parser(source);
  return {
    kind: "diagram", version: 1, diagramType: head, direction: "TD", layout: "extra",
    nodes: [], edges: [], subgraphs: [], extra: { type: head, data },
  };
}

// ---------- renderers ----------

function renderGit(data: any): string {
  const commits: any[] = data.commits ?? [];
  const branches: string[] = data.branches ?? ["main"];
  const lane = (b: string) => Math.max(0, branches.indexOf(b)) * 70 + 40;
  const rowH = 44;
  const W = Math.max(240, branches.length * 70 + 80);
  const H = Math.max(160, commits.length * rowH + 60);
  const out = [svgOpen(W, H, "git graph")];
  branches.forEach((b, i) => {
    out.push(text(i * 70 + 40, 20, b, 10));
    out.push(`<line x1="${i * 70 + 40}" y1="26" x2="${i * 70 + 40}" y2="${H - 20}" stroke="currentColor" stroke-width="1" stroke-dasharray="2,4"/>`);
  });
  const last = new Map<string, { x: number; y: number }>();
  commits.forEach((c, i) => {
    const x = lane(c.branch);
    const y = 44 + i * rowH;
    const prev = last.get(c.branch);
    if (prev) out.push(`<line x1="${prev.x}" y1="${prev.y}" x2="${x}" y2="${y}" stroke="currentColor" stroke-width="1.5"/>`);
    if (c.merge) {
      const target = last.get(c.merge);
      if (target) out.push(`<line x1="${target.x}" y1="${target.y}" x2="${x}" y2="${y}" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4,3"/>`);
    }
    out.push(`<circle cx="${x}" cy="${y}" r="7" fill="${c.merge ? "none" : "currentColor"}" stroke="currentColor" stroke-width="1.5"/>`);
    out.push(text(x + 14, y + 4, c.id, 10, "start"));
    if (c.tag) out.push(`<rect x="${x + 12}" y="${y + 8}" width="${c.tag.length * 6 + 10}" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1"/>` + text(x + 17 + c.tag.length * 3, y + 19, c.tag, 9));
    last.set(c.branch, { x, y });
  });
  out.push("</svg>");
  return out.join("");
}

function renderColumns(columns: Array<{ title: string; items: string[] }>, title?: string, extra?: (item: string, x: number, y: number) => string): string {
  const colW = 170;
  const gap = 20;
  const W = Math.max(320, columns.length * (colW + gap) + gap);
  let rows = 1;
  for (const c of columns) rows = Math.max(rows, c.items.length);
  const H = Math.max(180, 70 + rows * 42 + 20);
  const out = [svgOpen(W, H, title)];
  if (title) out.push(text(W / 2, 22, title, 14));
  columns.forEach((col, ci) => {
    const x = gap + ci * (colW + gap);
    out.push(`<rect x="${x}" y="36" width="${colW}" height="${H - 56}" rx="6" fill="none" stroke="currentColor" stroke-width="1.5"/>`);
    out.push(text(x + colW / 2, 54, col.title, 12));
    col.items.forEach((item, ri) => {
      const y = 66 + ri * 42;
      out.push(`<rect x="${x + 8}" y="${y}" width="${colW - 16}" height="32" rx="4" fill="none" stroke="currentColor" stroke-width="1"/>`);
      out.push(extra ? extra(item, x + colW / 2, y + 20) : text(x + colW / 2, y + 20, item, 11));
    });
  });
  out.push("</svg>");
  return out.join("");
}

function renderQuadrant(data: any): string {
  const size = 360;
  const pad = 50;
  const W = size + pad * 2;
  const H = size + pad * 2;
  const out = [svgOpen(W, H, data.title)];
  if (data.title) out.push(text(W / 2, 24, data.title, 14));
  out.push(`<rect x="${pad}" y="${pad}" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.5"/>`);
  out.push(`<line x1="${pad + size / 2}" y1="${pad}" x2="${pad + size / 2}" y2="${pad + size}" stroke="currentColor" stroke-width="1"/>`);
  out.push(`<line x1="${pad}" y1="${pad + size / 2}" x2="${pad + size}" y2="${pad + size / 2}" stroke="currentColor" stroke-width="1"/>`);
  const q: string[] = data.quadrants ?? [];
  if (q[0]) out.push(text(pad + size * 0.75, pad + 18, q[0], 10));
  if (q[1]) out.push(text(pad + size * 0.25, pad + 18, q[1], 10));
  if (q[2]) out.push(text(pad + size * 0.25, pad + size - 10, q[2], 10));
  if (q[3]) out.push(text(pad + size * 0.75, pad + size - 10, q[3], 10));
  const xa: string[] = data.xAxis ?? [];
  const ya: string[] = data.yAxis ?? [];
  if (xa[0]) out.push(text(pad, pad + size + 18, xa[0], 10, "start"));
  if (xa[1]) out.push(text(pad + size, pad + size + 18, xa[1], 10, "end"));
  if (ya[0]) out.push(text(pad - 8, pad + size, ya[0], 10, "end"));
  if (ya[1]) out.push(text(pad - 8, pad + 8, ya[1], 10, "end"));
  for (const p of data.points ?? []) {
    const x = pad + Math.min(1, Math.max(0, p.x)) * size;
    const y = pad + (1 - Math.min(1, Math.max(0, p.y))) * size;
    out.push(`<circle cx="${x}" cy="${y}" r="5" fill="currentColor"/>`);
    out.push(text(x + 8, y - 6, p.label, 10, "start"));
  }
  out.push("</svg>");
  return out.join("");
}

function renderSankey(data: any): string {
  const links: any[] = data.links ?? [];
  const names: string[] = [];
  for (const l of links) for (const n of [l.source, l.target]) if (!names.includes(n)) names.push(n);
  const depth = new Map<string, number>();
  for (const n of names) depth.set(n, 0);
  for (let pass = 0; pass < names.length; pass++) {
    for (const l of links) depth.set(l.target, Math.max(depth.get(l.target) ?? 0, (depth.get(l.source) ?? 0) + 1));
  }
  const maxDepth = Math.max(1, ...[...depth.values()]);
  const cols: string[][] = [];
  for (const n of names) {
    const d = depth.get(n) ?? 0;
    (cols[d] ??= []).push(n);
  }
  const W = Math.max(360, (maxDepth + 1) * 160 + 60);
  const H = Math.max(220, Math.max(...cols.map(c => c.length)) * 60 + 60);
  const pos = new Map<string, { x: number; y: number }>();
  cols.forEach((col, ci) => col.forEach((n, ri) => pos.set(n, { x: 40 + ci * 160, y: 40 + ri * 60 })));
  const total = (n: string): number => links.filter(l => l.source === n || l.target === n).reduce((s, l) => s + l.value, 0);
  const maxTotal = Math.max(1, ...names.map(total));
  const out = [svgOpen(W, H, "sankey diagram")];
  for (const l of links) {
    const a = pos.get(l.source);
    const b = pos.get(l.target);
    if (!a || !b) continue;
    const sw = 2 + (l.value / maxTotal) * 18;
    const mx = (a.x + 20 + b.x) / 2;
    out.push(`<path d="M${a.x + 20},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-opacity="0.35"/>`);
  }
  for (const n of names) {
    const p = pos.get(n)!;
    out.push(`<rect x="${p.x}" y="${p.y - 14}" width="20" height="28" fill="currentColor"/>`);
    out.push(text(p.x + 26, p.y + 4, n, 11, "start"));
  }
  out.push("</svg>");
  return out.join("");
}

function renderTreemap(data: any): string {
  const items: any[] = (data.items ?? []).filter((i: any) => i.value > 0);
  const total = items.reduce((s, i) => s + i.value, 0) || 1;
  const W = 420;
  const H = 260;
  const out = [svgOpen(W, H, "treemap")];
  let x = 0;
  let y = 0;
  let rowH = H;
  let remaining = total;
  let rowWidth = W;
  items.forEach((item, i) => {
    const share = item.value / remaining;
    const w = i === items.length - 1 ? rowWidth : rowWidth * share;
    out.push(`<rect x="${x}" y="${y}" width="${Math.max(0, w)}" height="${rowH}" fill="none" stroke="currentColor" stroke-width="1.5"/>`);
    if (w > 30 && rowH > 16) out.push(text(x + w / 2, y + rowH / 2, `${item.name} (${item.value})`, 10));
    x += w;
    rowWidth -= w;
    remaining -= item.value;
    if (remaining <= 0) { rowH = 0; }
  });
  out.push("</svg>");
  return out.join("");
}

function renderXY(data: any): string {
  const labels: string[] = data.xLabels ?? [];
  const bars: number[] = data.bars ?? [];
  const series: number[] = data.lineSeries ?? [];
  const values = [...bars, ...series];
  const [yMin, yMax] = data.yRange ?? [0, Math.max(1, ...values)];
  const W = Math.max(360, labels.length * 70 + 80);
  const H = 280;
  const padL = 50;
  const padB = 40;
  const plotW = W - padL - 20;
  const plotH = H - padB - 40;
  const yOf = (v: number) => 40 + plotH - ((v - yMin) / (yMax - yMin || 1)) * plotH;
  const out = [svgOpen(W, H, data.title)];
  if (data.title) out.push(text(W / 2, 22, data.title, 14));
  out.push(`<line x1="${padL}" y1="40" x2="${padL}" y2="${40 + plotH}" stroke="currentColor" stroke-width="1.5"/>`);
  out.push(`<line x1="${padL}" y1="${40 + plotH}" x2="${padL + plotW}" y2="${40 + plotH}" stroke="currentColor" stroke-width="1.5"/>`);
  if (data.yLabel) out.push(text(14, 40 + plotH / 2, data.yLabel, 10, "start"));
  const step = plotW / Math.max(1, labels.length);
  labels.forEach((label, i) => {
    const cx = padL + step * i + step / 2;
    out.push(text(cx, 40 + plotH + 18, label, 10));
    if (bars[i] !== undefined) {
      const top = yOf(bars[i]!);
      out.push(`<rect x="${cx - step / 4}" y="${top}" width="${step / 2}" height="${40 + plotH - top}" fill="currentColor" fill-opacity="0.35" stroke="currentColor" stroke-width="1"/>`);
    }
  });
  if (series.length) {
    const pts = series.map((v, i) => `${padL + step * i + step / 2},${yOf(v)}`).join(" ");
    out.push(`<polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2"/>`);
  }
  out.push("</svg>");
  return out.join("");
}

function renderVenn(data: any): string {
  const circles: string[] = data.circles ?? [];
  const overlaps: any[] = data.overlaps ?? [];
  const r = 80;
  const W = Math.max(300, circles.length * 110 + 60);
  const H = 240;
  const out = [svgOpen(W, H, "venn diagram")];
  circles.forEach((label, i) => {
    const cx = 80 + i * 110;
    out.push(`<circle cx="${cx}" cy="${H / 2}" r="${r}" fill="none" stroke="currentColor" stroke-width="1.5"/>`);
    out.push(text(cx, H / 2 - r - 8, label, 11));
  });
  for (const o of overlaps) {
    const idx = o.sets.map((s: string) => circles.findIndex(c => c === s)).filter((i: number) => i >= 0);
    const cx = idx.length ? idx.reduce((s: number, i: number) => s + (80 + i * 110), 0) / idx.length : W / 2;
    out.push(text(cx, H / 2 + 4, o.label, 10));
  }
  out.push("</svg>");
  return out.join("");
}

function renderWardley(data: any): string {
  const comps: any[] = data.components ?? [];
  const links: Link[] = data.links ?? [];
  const W = 460;
  const H = 320;
  const pad = 40;
  const xOf = (x: number) => pad + x * (W - pad * 2);
  const yOf = (y: number) => H - pad - y * (H - pad * 2);
  const out = [svgOpen(W, H, data.title)];
  if (data.title) out.push(text(W / 2, 22, data.title, 14));
  out.push(`<line x1="${pad}" y1="${pad}" x2="${pad}" y2="${H - pad}" stroke="currentColor" stroke-width="1.5"/>`);
  out.push(`<line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" stroke="currentColor" stroke-width="1.5"/>`);
  out.push(text(W / 2, H - 12, "Evolution", 10));
  out.push(text(14, pad + 8, "Value chain", 10, "start"));
  const pos = new Map(comps.map(c => [c.name, { x: xOf(c.x), y: yOf(c.y) }]));
  for (const l of links) {
    const a = pos.get(l.from);
    const b = pos.get(l.to);
    if (!a || !b) continue;
    out.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="currentColor" stroke-width="1.5" marker-end="url(#arrow)"/>`);
  }
  for (const c of comps) {
    const p = pos.get(c.name)!;
    out.push(`<circle cx="${p.x}" cy="${p.y}" r="6" fill="currentColor"/>`);
    out.push(text(p.x + 10, p.y - 8, c.name, 10, "start"));
  }
  out.push("</svg>");
  return out.join("");
}

export function renderExtraSVG(model: ExtraDiagram): string {
  const { type, data } = model.extra;
  switch (type) {
    case "gitGraph": return renderGit(data);
    case "journey": {
      const sections: any[] = (data as any).sections ?? [];
      return renderColumns(
        sections.map(s => ({ title: s.name, items: s.tasks.map((t: any) => `${t.name} (${t.score})${t.actors.length ? " — " + t.actors.join(", ") : ""}`) })),
        (data as any).title,
      );
    }
    case "timeline": {
      const periods: any[] = (data as any).periods ?? [];
      return renderColumns(periods.map(p => ({ title: p.label, items: p.events })), (data as any).title);
    }
    case "kanban": {
      const columns: any[] = (data as any).columns ?? [];
      return renderColumns(columns.map(c => ({ title: c.title, items: c.cards })));
    }
    case "quadrantChart": return renderQuadrant(data);
    case "sankey-beta": case "sankey": return renderSankey(data);
    case "treemap-beta": case "treemap": return renderTreemap(data);
    case "xychart-beta": case "xychart": return renderXY(data);
    case "venn": return renderVenn(data);
    case "wardley": return renderWardley(data);
    case "activityDiagram": case "activity": case "swimlane": {
      const lanes: any[] = (data as any).lanes ?? [];
      const boxes: Box[] = [];
      const lanesOut: Array<{ name: string; y: number; h: number }> = [];
      lanes.forEach((lane, li) => {
        const y = 40 + li * 90;
        lanesOut.push({ name: lane.name, y, h: 80 });
        lane.steps.forEach((step: string, si: number) => {
          boxes.push({ id: step, label: step, x: 60 + si * 170, y: y + 20, w: 140, h: 40 });
        });
      });
      return renderBoxes(boxes, (data as any).links ?? [], undefined, lanesOut);
    }
    case "useCaseDiagram": case "useCase": {
      const boxes: Box[] = [];
      for (const a of (data as any).actors ?? []) boxes.push({ id: a, label: a, x: 0, y: 0, w: 0, h: 0, shape: "actor" });
      for (const c of (data as any).cases ?? []) boxes.push({ id: c, label: c, x: 0, y: 0, w: 0, h: 0, shape: "ellipse" });
      grid(boxes, Math.max(2, Math.ceil(Math.sqrt(boxes.length))), 150, 56);
      return renderBoxes(boxes, (data as any).links ?? []);
    }
    case "network": {
      const nodes: any[] = (data as any).nodes ?? [];
      const r = Math.max(60, nodes.length * 16);
      const cx = r + 60;
      const cy = r + 40;
      const boxes: Box[] = nodes.map((n, i) => {
        const a = (i / Math.max(1, nodes.length)) * Math.PI * 2;
        return { id: n.id, label: n.label, x: cx + Math.cos(a) * r - 60, y: cy + Math.sin(a) * r - 20, w: 120, h: 40 };
      });
      return renderBoxes(boxes, (data as any).links ?? []);
    }
    case "architecture-beta": case "architecture": {
      const boxes: Box[] = [];
      for (const g of (data as any).groups ?? []) boxes.push({ id: g.id, label: g.label, kind: "group", x: 0, y: 0, w: 0, h: 0 });
      for (const s of (data as any).services ?? []) boxes.push({ id: s.id, label: s.label, kind: s.kind, x: 0, y: 0, w: 0, h: 0 });
      grid(boxes, Math.max(2, Math.ceil(Math.sqrt(boxes.length))));
      return renderBoxes(boxes, (data as any).links ?? []);
    }
    case "C4Context": case "C4Container": case "C4Component": case "C4Dynamic": case "C4Deployment": {
      const boxes: Box[] = ((data as any).elements ?? []).map((e: any) => ({ id: e.id, label: e.label, sub: e.sub, kind: e.kind, x: 0, y: 0, w: 0, h: 0 }));
      grid(boxes, Math.max(2, Math.ceil(Math.sqrt(boxes.length))), 170, 60);
      return renderBoxes(boxes, (data as any).links ?? [], (data as any).title);
    }
    case "requirementDiagram": {
      const boxes: Box[] = [];
      for (const r of (data as any).requirements ?? []) boxes.push({ id: r.name, label: r.name, sub: r.text, kind: `${r.kind}${r.risk ? " · risk " + r.risk : ""}`, x: 0, y: 0, w: 0, h: 0 });
      for (const e of (data as any).elements ?? []) boxes.push({ id: e.name, label: e.name, kind: e.type, x: 0, y: 0, w: 0, h: 0 });
      grid(boxes, Math.max(2, Math.ceil(Math.sqrt(boxes.length))), 180, 60);
      return renderBoxes(boxes, (data as any).links ?? []);
    }
    case "block-beta": case "block": {
      const boxes: Box[] = ((data as any).blocks ?? []).map((b: any) => ({ id: b.id, label: b.label, x: 0, y: 0, w: 0, h: 0 }));
      grid(boxes, (data as any).columns ?? 3, 140, 46);
      return renderBoxes(boxes, (data as any).links ?? []);
    }
    case "dependencyGraph": case "dependency": {
      const boxes: Box[] = ((data as any).nodes ?? []).map((n: any) => ({ id: n.id, label: n.label, x: 0, y: 0, w: 0, h: 0 }));
      grid(boxes, Math.max(2, Math.ceil(Math.sqrt(boxes.length))));
      return renderBoxes(boxes, (data as any).links ?? []);
    }
    default:
      return renderBoxes([], []);
  }
}
