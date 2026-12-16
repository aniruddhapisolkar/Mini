// MiniMath — module (Alice). KaTeX-parity typesetting + illustration DSL skeleton.

import type {
  ModuleKind, MeasureConstraints, MeasureResult, Size, RenderHandle,
} from "../MiniRender/core/types.js";
import type {
  ModuleDescriptor, SemanticModel, RenderContext, RenderResult, RenderNode,
} from "../MiniRender/core/interfaces.js";
import { register } from "../MiniRender/core/registry.js";
import {Parser} from "./parser.js";
import {buildHTML} from "./buildHTML.js";
import {buildMathML} from "./buildMathML.js";
import type {Expression} from "./nodes.js";

export interface MathOptions {
  displayMode?: boolean;
  throwOnError?: boolean;
  errorColor?: string;
  macros?: Record<string, string>;
  /** Known label -> number mappings for \ref / \eqref. */
  labels?: Record<string, string>;
  minRuleThickness?: number;
  maxSize?: number;
  maxExpand?: number;
  strict?: boolean | string;
  trust?: boolean | ((context: any) => boolean);
  colorIsTextColor?: boolean;
  fleqn?: boolean;
  leqno?: boolean;
  output?: "html" | "mathml" | "htmlAndMathml";
}

export interface MathModel extends SemanticModel {
  kind: "math";
  latex: string;
  options?: MathOptions;
  parsed?: Expression | undefined;
  error?: string | undefined;
}

export function parseLatex(latex: string, options: MathOptions = {}): { expr: Expression | null; error?: string } {
  try {
    const p = new Parser(latex, "math", { macros: options.macros, maxExpand: options.maxExpand, throwOnError: options.throwOnError, trust: options.trust });
    const expr = p.parse();
    return { expr };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (options.throwOnError) throw e;
    return { expr: null, error: msg };
  }
}

/**
 * Resolve \label / \ref / \eqref in place: labels get equation numbers in
 * document order, refs render the number (or "??" when unknown).
 */
export function resolveReferences(expr: Expression, provided: Record<string, string> = {}): Expression {
  const labels = new Map<string, string>();
  let counter = 0;
  const each = (nodes: Expression, fn: (n: any) => void): void => {
    for (const node of nodes as any[]) {
      fn(node);
      for (const key of Object.keys(node)) {
        const v = node[key];
        if (Array.isArray(v) && v.length && v[0] && typeof v[0] === "object" && "type" in v[0]) each(v as Expression, fn);
        else if (v && typeof v === "object" && "type" in v) each([v], fn);
      }
    }
  };
  each(expr, (node) => {
    if (node.type === "label" && !labels.has(node.id)) { counter++; labels.set(node.id, provided[node.id] ?? String(counter)); }
  });
  const rewrite = (nodes: Expression): Expression => {
    const out: Expression = [];
    for (const node of nodes as any[]) {
      for (const key of Object.keys(node)) {
        const v = node[key];
        if (Array.isArray(v) && v.length && v[0] && typeof v[0] === "object" && "type" in v[0]) node[key] = rewrite(v as Expression);
        else if (v && typeof v === "object" && "type" in v) node[key] = rewrite([v])[0];
      }
      if (node.type === "label") continue;
      if (node.type === "ref") {
        const value = labels.get(node.id) ?? provided[node.id] ?? "??";
        out.push({ type: "text", mode: "text", text: node.eqref ? `(${value})` : value } as any);
        continue;
      }
      out.push(node);
    }
    return out;
  };
  return rewrite(expr);
}

export function renderToHTML(latex: string, options: MathOptions = {}): string {
  const { expr, error } = parseLatex(latex, options);
  if (error) {
    const color = options.errorColor ?? "#cc0000";
    return `<span class="katex-error" style="color:${escapeHtml(color)}">${escapeHtml(latex)}</span>`;
  }
  return buildHTML(resolveReferences(expr!, options.labels), options, latex);
}

export function renderToMathML(latex: string, options: MathOptions = {}): string {
  const { expr } = parseLatex(latex, options);
  if (!expr) return "";
  return buildMathML(resolveReferences(expr, options.labels), options.displayMode ?? false, latex);
}

export const mathModule: ModuleDescriptor = {
  id: "math",
  name: "MiniMath",
  version: "0.1.0-phase2",
  capabilities: ["render:html", "measure:intrinsic", "compose:embed", "a11y:aria", "a11y:screenreader"],
  supportedBackends: ["html"],
  parse(input: unknown, options?: unknown): MathModel {
    const latex = String(input ?? "");
    const opts = (options as MathOptions) ?? {};
    const { expr, error } = parseLatex(latex, opts);
    return { kind: "math", version: 1, latex, options: opts, ...(expr ? { parsed: expr } : {}), ...(error ? { error } : {}), metadata: { options: opts } };
  },
  render(model: SemanticModel, ctx: RenderContext): RenderResult {
    const m = model as MathModel;
    const opts = m.options ?? {};
    const node: RenderNode = { id: `math-${Math.random().toString(36).slice(2)}`, kind: "math", children: [], metadata: { latex: m.latex } };
    const container = ctx.container.element as HTMLElement;
    const wrapper = document.createElement("span");
    wrapper.className = "mini-math";
    wrapper.setAttribute("role", "math");
    wrapper.setAttribute("aria-label", m.latex);
    wrapper.setAttribute("data-latex", m.latex);
    const paint = () => {
      wrapper.setAttribute("aria-label", m.latex);
      wrapper.setAttribute("data-latex", m.latex);
      node.metadata = { latex: m.latex };
      if (m.error) {
        wrapper.style.color = opts.errorColor ?? "#cc0000";
        wrapper.textContent = m.latex;
      } else {
        wrapper.style.color = "";
        wrapper.innerHTML = buildHTML(m.parsed!, opts, m.latex);
      }
    };
    paint();
    container.appendChild(wrapper);
    const handle: RenderHandle = {
      id: node.id,
      update(input) {
        const newLatex = String(input ?? "");
        const { expr, error } = parseLatex(newLatex, opts);
        m.latex = newLatex;
        if (expr) m.parsed = expr; else delete m.parsed;
        if (error) m.error = error; else delete m.error;
        paint();
      },
      destroy() { wrapper.remove(); },
    };
    return { handle, node };
  },
  measure(model: SemanticModel, _ctx: RenderContext, constraints?: MeasureConstraints): MeasureResult {
    const m = model as MathModel;
    const latex = m.latex;
    // Font-metric-aware width estimate: sum per-glyph canvas widths when available.
    let w = 8;
    try {
      if (typeof document !== "undefined") {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.font = "16px KaTeX_Main, serif";
          // Replace commands with representative glyphs, then measure per char
          const cleaned = latex.replace(/\\[a-zA-Z]+/g, "x");
          let sum = 0;
          for (const ch of cleaned) {
            sum += ctx.measureText(ch).width;
          }
          w = Math.max(8, sum);
        } else {
          w = Math.max(8, latex.length * 8);
        }
      } else {
        w = Math.max(8, latex.length * 8);
      }
    } catch {
      w = Math.max(8, latex.length * 8);
    }
    const h = 16;
    const avail = constraints?.availableWidth;
    const width = avail ? Math.min(w, avail) : w;
    return { intrinsic: { width: w, height: h }, min: { width: 8, height: h }, bbox: { x: 0, y: 0, width: w, height: h }, baseline: h * 0.8 };
  },
  dispose(instance) { instance.destroy(); },
};

register(mathModule);

export interface IllustrationScene { width?: number; height?: number; children: any[]; }
export function illustrate(source: string, container: HTMLElement, options?: any): RenderHandle {
  const w = options?.width ?? 400;
  const h = options?.height ?? 300;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", String(w));
  svg.setAttribute("height", String(h));
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("class", "mini-math-illustration");
  const cx = w / 2, cy = h / 2, scale = Math.min(w, h) / 4;
  const axis = document.createElementNS("http://www.w3.org/2000/svg", "g");
  axis.setAttribute("stroke", "currentColor"); axis.setAttribute("stroke-width", "1");
  const xline = document.createElementNS("http://www.w3.org/2000/svg", "line");
  xline.setAttribute("x1", "10"); xline.setAttribute("y1", String(cy)); xline.setAttribute("x2", String(w-10)); xline.setAttribute("y2", String(cy));
  const yline = document.createElementNS("http://www.w3.org/2000/svg", "line");
  yline.setAttribute("x1", String(cx)); yline.setAttribute("y1", "10"); yline.setAttribute("x2", String(cx)); yline.setAttribute("y2", String(h-10));
  axis.appendChild(xline); axis.appendChild(yline);
  svg.appendChild(axis);
  const name = (source || "sin").trim().toLowerCase();
  const fns: Record<string, (x: number) => number> = {
    sin: (x) => Math.sin(x), cos: (x) => Math.cos(x), tan: (x) => Math.tan(x),
    "x^2": (x) => x*x, "x^3": (x) => x*x*x, "x": (x) => x,
    sqrt: (x) => (x >= 0 ? Math.sqrt(x) : NaN),
    exp: (x) => Math.exp(x), log: (x) => (x > 0 ? Math.log(x) : NaN),
  };
  const fn = fns[name] ?? ((x: number) => Math.sin(x));
  const pts: string[] = [];
  const n = 200;
  const xmin = -3, xmax = 3;
  for (let i = 0; i <= n; i++) {
    const x = xmin + (xmax - xmin) * i / n;
    const y = fn(x);
    if (!isFinite(y)) { pts.push(""); continue; }
    const px = cx + x * scale / 2;
    const py = cy - y * scale / 2;
    pts.push(`${px.toFixed(2)},${py.toFixed(2)}`);
  }
  const polyline = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
  polyline.setAttribute("points", pts.filter(Boolean).join(" "));
  polyline.setAttribute("fill", "none"); polyline.setAttribute("stroke", "steelblue"); polyline.setAttribute("stroke-width", "2");
  svg.appendChild(polyline);
  const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
  label.setAttribute("x", "12"); label.setAttribute("y", "20"); label.setAttribute("font-size", "12"); label.setAttribute("fill", "currentColor");
  label.textContent = name;
  svg.appendChild(label);
  container.appendChild(svg);
  return { id: "illustration", update() {}, destroy() { svg.remove(); } };
}

export interface MathDelimiter { left: string; right: string; display: boolean }

export interface AutoRenderOptions extends MathOptions {
  /** Delimiters to look for. Default: $$...$$ (display) and $...$ (inline). */
  delimiters?: MathDelimiter[];
  /** Also render \(...\) and \[...\]. Default: false. */
  processEscapes?: boolean;
  /** Rewrite each math source before rendering. */
  preProcess?: (math: string) => string;
  /** Tags to skip. Default: script, style, noscript, code, pre, textarea. */
  ignoredTags?: string[];
  /** Copy the LaTeX source to the clipboard when a rendered formula is clicked. */
  copyTex?: boolean;
}

const DEFAULT_DELIMITERS: MathDelimiter[] = [
  { left: "$$", right: "$$", display: true },
  { left: "$", right: "$", display: false },
];
const DEFAULT_IGNORED = ["SCRIPT", "STYLE", "NOSCRIPT", "CODE", "PRE", "TEXTAREA"];

function escRe(s: string): string { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

function buildDelimiterRe(delims: MathDelimiter[], processEscapes: boolean): { re: RegExp; kinds: Array<{ display: boolean; group: string }> } {
  const parts: string[] = [];
  const kinds: Array<{ display: boolean; group: string }> = [];
  delims.forEach((d, i) => {
    parts.push(`(?<l${i}>${escRe(d.left)})(?<m${i}>[\\s\\S]+?)${escRe(d.right)}`);
    kinds.push({ display: d.display, group: `m${i}` });
  });
  if (processEscapes) {
    parts.push(`(?<le>\\\\\\[)(?<me>[\\s\\S]+?)\\\\\\]`);
    kinds.push({ display: true, group: "me" });
    parts.push(`(?<li>\\\\\\()(?<mi>[\\s\\S]+?)\\\\\\)`);
    kinds.push({ display: false, group: "mi" });
  }
  return { re: new RegExp(parts.join("|"), "g"), kinds };
}

/** Copy the LaTeX source of every rendered formula under `root` on click. */
export function enableCopyTex(root: HTMLElement): void {
  root.addEventListener("click", (ev) => {
    const target = (ev.target as HTMLElement | null)?.closest?.("[data-latex]") as HTMLElement | null;
    if (!target) return;
    const tex = target.getAttribute("data-latex") ?? "";
    const nav = (globalThis as any).navigator;
    if (nav?.clipboard?.writeText) { void nav.clipboard.writeText(tex); return; }
    const ta = document.createElement("textarea");
    ta.value = tex;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); } catch { /* clipboard unavailable */ }
    ta.remove();
  });
}

export function renderMathInElement(root: HTMLElement, options: AutoRenderOptions = {}): void {
  const delims = options.delimiters ?? DEFAULT_DELIMITERS;
  const ignored = new Set((options.ignoredTags ?? DEFAULT_IGNORED).map(t => t.toUpperCase()));
  const { re, kinds } = buildDelimiterRe(delims, options.processEscapes === true);
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || "";
      if (!options.processEscapes && !delims.some(d => text.includes(d.left))) return;
      re.lastIndex = 0;
      let match: RegExpExecArray | null;
      let lastIndex = 0;
      const frag = document.createDocumentFragment();
      let hasMath = false;
      while ((match = re.exec(text)) !== null) {
        const groups = match.groups ?? {};
        const kind = kinds.find(k => groups[k.group] !== undefined);
        if (!kind) continue;
        if (match.index > lastIndex) frag.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
        let latex = groups[kind.group] as string;
        if (options.preProcess) latex = options.preProcess(latex);
        const span = document.createElement("span");
        span.className = "mini-math-autorender";
        span.innerHTML = renderToHTML(latex, { ...options, displayMode: kind.display });
        frag.appendChild(span);
        lastIndex = re.lastIndex;
        hasMath = true;
      }
      if (hasMath) {
        if (lastIndex < text.length) frag.appendChild(document.createTextNode(text.slice(lastIndex)));
        node.parentNode?.replaceChild(frag, node);
      }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (ignored.has(el.tagName)) return;
      Array.from(el.childNodes).forEach(walk);
    }
  };
  walk(root);
  if (options.copyTex) enableCopyTex(root);
}

export interface MathStreamController {
  push(chunk: string): boolean;
  flush(): void;
  update(latex: string): MathUpdate;
  pause(): void;
  resume(): void;
  destroy(): void;
}

export interface MathUpdate { changedRanges: Array<{ start: number; end: number }> }

/**
 * Incremental math rendering: top-level parse nodes are rendered into their own
 * spans, and an update only replaces the spans whose node changed.
 */
export function createIncrementalMath(container: HTMLElement, options: MathOptions = {}): {
  update(latex: string): MathUpdate;
  destroy(): void;
} {
  const wrapper = document.createElement("span");
  wrapper.className = "mini-math mini-math-incremental";
  container.appendChild(wrapper);
  let keys: string[] = [];
  let spans: HTMLSpanElement[] = [];

  const nodesFor = (latex: string): { nodes: Expression; keys: string[] } | null => {
    const { expr, error } = parseLatex(latex, options);
    if (!expr) return null;
    const nodes = resolveReferences(expr, options.labels);
    return { nodes, keys: nodes.map(n => JSON.stringify(n)) };
  };

  return {
    update(latex: string): MathUpdate {
      const parsed = nodesFor(latex);
      if (!parsed) {
        wrapper.innerHTML = renderToHTML(latex, options);
        keys = [];
        spans = [];
        return { changedRanges: [{ start: 0, end: 1 }] };
      }
      // The parse-error placeholder is not part of the tracked spans.
      if (!spans.length && wrapper.firstChild) wrapper.replaceChildren();
      const { nodes, keys: nextKeys } = parsed;
      let prefix = 0;
      while (prefix < keys.length && prefix < nextKeys.length && keys[prefix] === nextKeys[prefix]) prefix++;
      let suffix = 0;
      while (suffix < keys.length - prefix && suffix < nextKeys.length - prefix
        && keys[keys.length - 1 - suffix] === nextKeys[nextKeys.length - 1 - suffix]) suffix++;
      const oldEnd = keys.length - suffix;
      const newEnd = nextKeys.length - suffix;
      for (let i = prefix; i < oldEnd; i++) spans[i]?.remove();
      const added: HTMLSpanElement[] = [];
      for (let i = prefix; i < newEnd; i++) {
        const span = document.createElement("span");
        span.className = "mini-math-node";
        span.innerHTML = buildHTML([nodes[i]!], options, latex);
        added.push(span);
      }
      const anchor = spans[oldEnd] ?? null;
      for (const span of added) wrapper.insertBefore(span, anchor);
      spans = [...spans.slice(0, prefix), ...added, ...spans.slice(oldEnd)];
      keys = nextKeys;
      return { changedRanges: prefix === newEnd ? [] : [{ start: prefix, end: newEnd }] };
    },
    destroy() { wrapper.remove(); },
  };
}

export function createMathStream(container: HTMLElement, options: MathOptions = {}): MathStreamController {
  let buffer = "";
  let paused = false;
  const wrapper = document.createElement("span");
  wrapper.className = "mini-math-stream";
  container.appendChild(wrapper);
  const incremental = createIncrementalMath(wrapper, options);
  const render = () => { incremental.update(buffer); };
  return {
    push(chunk: string): boolean {
      buffer += chunk;
      if (paused) return false; // backpressure: caller should stop sending
      render();
      return true;
    },
    flush() { render(); },
    update(latex: string) { buffer = latex; return incremental.update(latex); },
    pause() { paused = true; },
    resume() { paused = false; render(); },
    destroy() { incremental.destroy(); wrapper.remove(); },
  };
}

export default mathModule;

function escapeHtml(s: string): string { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
