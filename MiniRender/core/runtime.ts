// MiniRender — shared runtime services: events, profiling, serialization,
// incremental diffing, accessibility helpers and export.

import type { RenderNode } from "./interfaces.js";

// ---------- events ----------

export type EventHandler = (payload: unknown) => void;

/** Minimal pub/sub bus with wildcard listeners. */
export class EventBus {
  private handlers = new Map<string, Set<EventHandler>>();

  on(type: string, handler: EventHandler): () => void {
    let set = this.handlers.get(type);
    if (!set) { set = new Set(); this.handlers.set(type, set); }
    set.add(handler);
    return () => { set?.delete(handler); };
  }

  once(type: string, handler: EventHandler): () => void {
    const off = this.on(type, (payload) => { off(); handler(payload); });
    return off;
  }

  emit(type: string, payload?: unknown): void {
    for (const handler of this.handlers.get(type) ?? []) handler(payload);
    for (const handler of this.handlers.get("*") ?? []) handler({ type, payload });
  }

  clear(): void { this.handlers.clear(); }
}

/**
 * Attach DOM listeners and get back a disposer, so nothing leaks when a
 * render handle is destroyed.
 */
export function bindEvents(
  target: EventTarget,
  handlers: Record<string, EventListenerOrEventListenerObject>,
): () => void {
  const entries = Object.entries(handlers);
  for (const [type, handler] of entries) target.addEventListener(type, handler);
  return () => { for (const [type, handler] of entries) target.removeEventListener(type, handler); };
}

// ---------- profiling ----------

export interface ProfileEntry { label: string; count: number; totalMs: number; maxMs: number }

/** Records durations of named operations for diagnostics. */
export class Profiler {
  private entries = new Map<string, ProfileEntry>();
  private enabled: boolean;

  constructor(enabled = true) { this.enabled = enabled; }

  measure<T>(label: string, fn: () => T): T {
    if (!this.enabled) return fn();
    const start = now();
    try { return fn(); } finally { this.record(label, now() - start); }
  }

  async measureAsync<T>(label: string, fn: () => Promise<T>): Promise<T> {
    if (!this.enabled) return fn();
    const start = now();
    try { return await fn(); } finally { this.record(label, now() - start); }
  }

  private record(label: string, ms: number): void {
    const entry = this.entries.get(label) ?? { label, count: 0, totalMs: 0, maxMs: 0 };
    entry.count++;
    entry.totalMs += ms;
    entry.maxMs = Math.max(entry.maxMs, ms);
    this.entries.set(label, entry);
  }

  report(): ProfileEntry[] {
    return [...this.entries.values()].map(e => ({ ...e, totalMs: Math.round(e.totalMs * 1000) / 1000, maxMs: Math.round(e.maxMs * 1000) / 1000 }));
  }

  clear(): void { this.entries.clear(); }
}

function now(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

// ---------- serialization ----------

/** JSON-safe copy of a render tree; functions and DOM nodes are dropped. */
export function serializeNode(node: RenderNode): RenderNode {
  const out: RenderNode = { id: node.id, kind: node.kind };
  if (node.bounds) out.bounds = { ...node.bounds };
  if (node.metadata) {
    const meta: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node.metadata)) {
      if (typeof v === "function" || (typeof v === "object" && v !== null && "nodeType" in (v as object))) continue;
      meta[k] = v;
    }
    out.metadata = meta;
  }
  if (node.children) out.children = node.children.map(serializeNode);
  return out;
}

export function serializeToJSON(node: RenderNode): string {
  return JSON.stringify(serializeNode(node));
}

export function deserializeFromJSON(json: string): RenderNode {
  const parsed = JSON.parse(json) as RenderNode;
  if (!parsed || typeof parsed.id !== "string" || typeof parsed.kind !== "string") {
    throw new TypeError("Not a serialized render node");
  }
  return parsed;
}

// ---------- incremental rendering ----------

export type Patch =
  | { type: "replace"; path: number[]; node: RenderNode }
  | { type: "insert"; path: number[]; index: number; node: RenderNode }
  | { type: "remove"; path: number[]; index: number };

/** Structural diff of two render trees, shallowest-first. */
export function diffNodes(prev: RenderNode | undefined, next: RenderNode, path: number[] = []): Patch[] {
  if (!prev) return [{ type: "replace", path, node: next }];
  const patches: Patch[] = [];
  if (prev.id !== next.id || prev.kind !== next.kind || JSON.stringify(prev.bounds) !== JSON.stringify(next.bounds)
    || JSON.stringify(prev.metadata ?? {}) !== JSON.stringify(next.metadata ?? {})) {
    return [{ type: "replace", path, node: next }];
  }
  const a = prev.children ?? [];
  const b = next.children ?? [];
  const shared = Math.min(a.length, b.length);
  for (let i = 0; i < shared; i++) patches.push(...diffNodes(a[i], b[i]!, [...path, i]));
  for (let i = shared; i < b.length; i++) patches.push({ type: "insert", path, index: i, node: b[i]! });
  for (let i = a.length - 1; i >= shared; i--) patches.push({ type: "remove", path, index: i });
  return patches;
}

function nodeAt(root: RenderNode, path: number[]): RenderNode | undefined {
  let node: RenderNode | undefined = root;
  for (const index of path) node = node?.children?.[index];
  return node;
}

/** Apply patches to a mutable tree and return the number applied. */
export function applyPatches(root: RenderNode, patches: Patch[]): number {
  let applied = 0;
  for (const patch of patches) {
    if (patch.type === "replace") {
      if (patch.path.length === 0) {
        root.id = patch.node.id;
        root.kind = patch.node.kind;
        if (patch.node.bounds) root.bounds = patch.node.bounds;
        else delete root.bounds;
        if (patch.node.metadata) root.metadata = patch.node.metadata;
        else delete root.metadata;
        if (patch.node.children) root.children = patch.node.children;
        else delete root.children;
        applied++;
        continue;
      }
      const parent = nodeAt(root, patch.path.slice(0, -1));
      const index = patch.path[patch.path.length - 1]!;
      if (parent?.children?.[index]) {
        parent.children[index] = patch.node;
        applied++;
      }
      continue;
    }
    const parent = nodeAt(root, patch.path);
    if (!parent) continue;
    if (patch.type === "insert") {
      parent.children ??= [];
      parent.children.splice(patch.index, 0, patch.node);
      applied++;
    } else if (parent.children) {
      parent.children.splice(patch.index, 1);
      applied++;
    }
  }
  return applied;
}

// ---------- accessibility ----------

export interface AriaOptions {
  role?: string;
  label?: string;
  description?: string;
  hidden?: boolean;
  focusable?: boolean;
  live?: "polite" | "assertive" | "off";
}

/** Apply ARIA attributes to an element; returns a disposer that removes them. */
export function applyAria(el: HTMLElement, options: AriaOptions): () => void {
  const applied: string[] = [];
  const set = (name: string, value: string) => { el.setAttribute(name, value); applied.push(name); };
  if (options.role) set("role", options.role);
  if (options.label) set("aria-label", options.label);
  if (options.description) set("aria-describedby", options.description);
  if (options.hidden) set("aria-hidden", "true");
  if (options.focusable) el.tabIndex = 0;
  if (options.live) set("aria-live", options.live);
  return () => { for (const name of applied) el.removeAttribute(name); };
}

/** Announce a message to screen readers through a polite live region. */
export function announce(message: string, politeness: "polite" | "assertive" = "polite"): void {
  if (typeof document === "undefined") return;
  let region = document.getElementById("mini-live-region");
  if (!region) {
    region = document.createElement("div");
    region.id = "mini-live-region";
    region.style.position = "absolute";
    region.style.width = "1px";
    region.style.height = "1px";
    region.style.overflow = "hidden";
    region.style.clip = "rect(1px, 1px, 1px, 1px)";
    document.body.appendChild(region);
  }
  region.setAttribute("aria-live", politeness);
  region.textContent = message;
}

// ---------- export ----------

export type ExportFormat = "svg" | "json" | "png";

/** Serialize a render tree or an element to SVG, JSON or PNG. */
const isElementLike = (value: unknown): value is Element =>
  typeof (value as { nodeType?: unknown } | null)?.nodeType === "number";

export async function exportRender(source: RenderNode | Element, format: ExportFormat): Promise<string | Blob> {
  if (format === "json") {
    if (isElementLike(source)) throw new TypeError("JSON export needs a render node");
    return serializeToJSON(source as RenderNode);
  }
  const svgText = isElementLike(source) ? svgFromElement(source) : svgFromNode(source as RenderNode);
  if (format === "svg") return svgText;
  return rasterize(svgText);
}

function svgFromElement(el: Element): string {
  if (el.tagName.toLowerCase() === "svg") return new XMLSerializer().serializeToString(el);
  const inner = el.querySelector("svg");
  return inner ? new XMLSerializer().serializeToString(inner) : `<svg xmlns="http://www.w3.org/2000/svg"></svg>`;
}

function svgFromNode(node: RenderNode): string {
  const bounds = node.bounds ?? { x: 0, y: 0, width: 100, height: 100 };
  const rects = (node.children ?? []).map(child => {
    const b = child.bounds ?? { x: 0, y: 0, width: 10, height: 10 };
    return `<rect x="${b.x}" y="${b.y}" width="${b.width}" height="${b.height}" fill="none" stroke="currentColor"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${bounds.width}" height="${bounds.height}" viewBox="${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}">${rects}</svg>`;
}

/** Rasterize SVG text to a PNG blob through a canvas. Browser only. */
export async function rasterize(svgText: string, width = 800, height = 600): Promise<Blob> {
  if (typeof document === "undefined" || typeof Image === "undefined") {
    throw new Error("PNG export needs a browser environment");
  }
  const svg = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svg);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("Could not rasterize SVG"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas is unavailable");
    ctx.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("PNG encoding failed"))), "image/png");
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- security ----------

/**
 * Content-Security-Policy guidance for applications that render Mini output.
 * Mini emits inline `style` attributes and inline SVG, so `unsafe-inline` is
 * required for styles unless the host rewrites them; scripts are never emitted.
 */
export function cspGuidance(): { directives: Record<string, string[]>; notes: string[] } {
  return {
    directives: {
      "default-src": ["'self'"],
      "script-src": ["'self'"],
      "style-src": ["'self'", "'unsafe-inline'"],
      "img-src": ["'self'", "data:", "blob:"],
      "font-src": ["'self'", "data:"],
      "object-src": ["'none'"],
      "base-uri": ["'self'"],
    },
    notes: [
      "Mini never emits <script>; script-src can stay strict.",
      "Inline style attributes are used for theming, so style-src needs 'unsafe-inline'.",
      "Raw HTML from MiniText is sanitized by default; pass sanitize:false only for trusted input.",
      "Link and image URLs are filtered by isSafeUrl when sanitization is on.",
    ],
  };
}
