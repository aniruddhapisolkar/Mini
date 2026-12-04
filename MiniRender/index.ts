// MiniRender — default implementations of shared services (Phase 1, aligned with Cortana)

import type {
  BackendId, Diagnostic, ModuleKind, RenderHandle, RenderTarget, StyleScope,
} from "./core/types.js";
import type {
  Backend, Cache, Diagnostics, RenderContext, RenderNode, ResourceManager, Scheduler,
} from "./core/interfaces.js";

// ---- Diagnostics ----
export class DefaultDiagnostics implements Diagnostics {
  private errors: Diagnostic[] = [];
  private warnings: Diagnostic[] = [];
  report(d: Diagnostic): void {
    if (d.level === "error") this.errors.push(d);
    else if (d.level === "warning") this.warnings.push(d);
  }
  getErrors(): Diagnostic[] { return [...this.errors]; }
  getWarnings(): Diagnostic[] { return [...this.warnings]; }
  clear(): void { this.errors = []; this.warnings = []; }
}

// ---- Scheduler ----
export class DefaultScheduler implements Scheduler {
  private queue: Array<() => void> = [];
  private invalidated = new Set<string>();
  schedule(fn: () => void): void { this.queue.push(fn); }
  invalidate(nodeId: string): void { this.invalidated.add(nodeId); }
  flush(): void {
    const q = this.queue.splice(0);
    this.invalidated.clear();
    for (const fn of q) fn();
  }
}

// ---- Cache ----
export class DefaultCache implements Cache {
  private store = new Map<string, unknown>();
  get<T>(key: string): T | undefined { return this.store.get(key) as T | undefined; }
  set<T>(key: string, value: T): void { this.store.set(key, value); }
  has(key: string): boolean { return this.store.has(key); }
  delete(key: string): void { this.store.delete(key); }
  clear(): void { this.store.clear(); }
}

// ---- ResourceManager ----
export class DefaultResourceManager implements ResourceManager {
  private store = new Map<string, { value: unknown; refs: number }>();
  acquire(key: string, factory: () => unknown): unknown {
    const existing = this.store.get(key);
    if (existing) { existing.refs++; return existing.value; }
    const value = factory();
    this.store.set(key, { value, refs: 1 });
    return value;
  }
  release(key: string): void {
    const existing = this.store.get(key);
    if (existing && --existing.refs === 0) this.store.delete(key);
  }
  has(key: string): boolean { return this.store.has(key); }
}

// ---- Backend resolution ----
export function resolveBackend(
  requested: BackendId | undefined,
  moduleSupported: BackendId[],
  available: BackendId[],
): BackendId | null {
  if (requested && moduleSupported.includes(requested) && available.includes(requested)) return requested;
  return moduleSupported.find(b => available.includes(b)) ?? null;
}

export function createScope(id: string, variables: Record<string, string> = {}, parent?: StyleScope): StyleScope {
  if (parent) return { id, variables, parent };
  return { id, variables };
}

export { htmlBackend } from "./backends/html.js";
export { svgBackend } from "./backends/svg.js";
export { canvasBackend, createCanvasBackend } from "./backends/canvas.js";
export { webglBackend, createWebGLBackend, isWebGLAvailable } from "./backends/webgl.js";
export {
  EventBus, bindEvents, Profiler, serializeNode, serializeToJSON, deserializeFromJSON,
  diffNodes, applyPatches, applyAria, announce, exportRender, rasterize, cspGuidance,
} from "./core/runtime.js";
export type { Patch, ProfileEntry, AriaOptions, ExportFormat } from "./core/runtime.js";
export { createRenderHandle } from "./core/lifecycle.js";
export type { BackendId } from "./core/types.js";
export type { Backend } from "./core/interfaces.js";
export * from "./core/types.js";
export * from "./core/interfaces.js";
export * from "./core/registry.js";
export { TextProcessor, Typography, sanitizeHtml, isSafeUrl, CanvasTextMeasurer, createSpan, decodeHtmlEntities } from "./text/index.js";
