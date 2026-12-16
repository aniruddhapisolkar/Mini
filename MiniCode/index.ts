// MiniCode — module implementation (Phase 2)

import type {
  ModuleDescriptor, SemanticModel, RenderContext, RenderResult, RenderNode,
} from "../MiniRender/core/interfaces.js";
import type { RenderHandle, MeasureConstraints, MeasureResult } from "../MiniRender/core/types.js";
import { register } from "../MiniRender/core/registry.js";
import { tokenize, tokenizeIncremental, computeFoldRanges, getGrammar, listLanguages } from "./tokenizer.js";
import type { CodeModel, CodeToken, IncrementalState, FoldRange } from "./types.js";
import { getTheme } from "./themes.js";
import { TextProcessor } from "../MiniRender/text/index.js";
const escapeHtml = TextProcessor.escapeHtml;

function paintCode(wrapper: HTMLElement, m: CodeModel, opts: Record<string, unknown>): void {
  const themeId = (opts.theme as string) || "github-light";
  const theme = getTheme(themeId);
  const lineNumbers = opts.lineNumbers !== false;
  const highlightLines = (opts.highlightLines as number[]) || [];
  const diff = (opts.diff as Array<{ line: number; type: "add" | "del" }>) || [];
  const lines = m.lines;
  const lineTokens: CodeToken[][] = lines.map(() => []);
  for (const t of m.tokens) {
    if (t.text === "\n") continue;
    if (t.line >= 0 && t.line < lineTokens.length) {
      const arr = lineTokens[t.line];
      if (arr) arr.push(t);
    }
  }

  wrapper.innerHTML = "";
  wrapper.className = "mini-code";
  wrapper.style.background = theme.background;
  wrapper.style.color = theme.foreground;
  wrapper.style.fontFamily = "ui-monospace, SFMono-Regular, Menlo, monospace";
  wrapper.style.fontSize = "13px";
  wrapper.style.lineHeight = "1.5";
  wrapper.style.padding = "12px";
  wrapper.style.borderRadius = "6px";
  wrapper.style.overflow = "auto";

  const pre = document.createElement("pre");
  pre.style.margin = "0";
  const code = document.createElement("code");
  code.className = `language-${m.language}`;

  // folding: gutter toggles collapse a block into a one-line placeholder
  const folding = opts.fold !== false;
  const ranges: FoldRange[] = folding ? computeFoldRanges(m.source) : [];
  const rangeAt = new Map<number, FoldRange>();
  for (const r of ranges) rangeAt.set(r.start, r);
  const collapsed = new Set<number>((opts.foldedLines as number[]) ?? []);
  const lineEls: HTMLElement[] = [];
  const onLineClick = opts.onLineClick as ((line: number, ev: MouseEvent) => void) | undefined;
  const onTokenClick = opts.onTokenClick as ((token: CodeToken, ev: MouseEvent) => void) | undefined;
  const annotations = (opts.annotations as Array<{ line: number; text: string; kind?: string }>) ?? [];
  const annotationAt = new Map<number, string>();
  for (const a of annotations) annotationAt.set(a.line, a.text);

  for (let li = 0; li < lines.length; li++) {
    const lineEl = document.createElement("div");
    lineEl.className = "mini-code-line";
    lineEl.setAttribute("data-line", String(li + 1));
    if (highlightLines.includes(li + 1)) lineEl.style.background = "rgba(255,235,59,0.15)";
    const diffEntry = diff.find(d => d.line === li + 1);
    if (diffEntry) {
      lineEl.style.background = diffEntry.type === "add" ? "rgba(46,160,67,0.15)" : "rgba(248,81,73,0.15)";
    }

    lineEls.push(lineEl);
    const fold = rangeAt.get(li + 1);
    if (fold) {
      const toggle = document.createElement("span");
      toggle.className = "mini-code-fold";
      toggle.textContent = collapsed.has(li + 1) ? "▸" : "▾";
      toggle.style.cursor = "pointer";
      toggle.style.marginRight = "0.4em";
      toggle.style.userSelect = "none";
      toggle.setAttribute("role", "button");
      toggle.setAttribute("aria-label", `Fold lines ${fold.start}-${fold.end}`);
      toggle.addEventListener("click", () => {
        const now = collapsed.has(fold.start);
        if (now) collapsed.delete(fold.start); else collapsed.add(fold.start);
        toggle.textContent = now ? "▾" : "▸";
        for (let k = fold.start + 1; k <= fold.end; k++) {
          const el = lineEls[k - 1];
          if (el) el.style.display = now ? "" : "none";
        }
        placeholder.style.display = now ? "none" : "";
        placeholder.textContent = `⋯ ${fold.end - fold.start} lines`;
      });
      lineEl.insertBefore(toggle, lineEl.firstChild);
      const placeholder = document.createElement("div");
      placeholder.className = "mini-code-folded";
      placeholder.style.display = collapsed.has(li + 1) ? "" : "none";
      placeholder.style.color = theme.colors.comment ?? theme.foreground;
      placeholder.textContent = `⋯ ${fold.end - fold.start} lines`;
      code.appendChild(lineEl);
      code.appendChild(placeholder);
      if (collapsed.has(li + 1)) {
        for (let k = fold.start + 1; k <= fold.end; k++) {
          const el = lineEls[k - 1];
          if (el) el.style.display = "none";
        }
      }
    }
    if (onLineClick) lineEl.addEventListener("click", (ev) => onLineClick(li + 1, ev as MouseEvent));

    if (lineNumbers) {
      const ln = document.createElement("span");
      ln.className = "mini-code-lineno";
      ln.textContent = String(li + 1);
      ln.style.display = "inline-block";
      ln.style.width = "3em";
      ln.style.textAlign = "right";
      ln.style.marginRight = "1em";
      ln.style.color = theme.colors.comment ?? theme.foreground;
      ln.style.userSelect = "none";
      lineEl.appendChild(ln);
    }

    if (diffEntry) {
      const marker = document.createElement("span");
      marker.textContent = diffEntry.type === "add" ? "+" : "-";
      marker.style.marginRight = "0.5em";
      marker.style.color = diffEntry.type === "add" ? "#2ea043" : "#f85149";
      lineEl.appendChild(marker);
    }

    const toks = lineTokens[li] || [];
    if (toks.length === 0) {
      const span = document.createElement("span");
      span.textContent = lines[li] || " ";
      span.style.color = theme.foreground;
      lineEl.appendChild(span);
    } else {
      for (const tok of toks) {
        const span = document.createElement("span");
        span.className = `token ${tok.scope}`;
        span.textContent = tok.text;
        span.style.color = theme.colors[tok.scope] || theme.foreground;
        if (tok.annotation) {
          span.title = tok.annotation;
          span.setAttribute("data-annotation", tok.annotation);
        }
        if (onTokenClick) span.addEventListener("click", (ev) => onTokenClick(tok, ev as MouseEvent));
        lineEl.appendChild(span);
      }
    }
    const note = annotationAt.get(li + 1);
    if (note) {
      const badge = document.createElement("span");
      badge.className = "mini-code-annotation";
      badge.textContent = note;
      badge.style.marginLeft = "1em";
      badge.style.color = theme.colors.comment ?? theme.foreground;
      badge.style.fontStyle = "italic";
      lineEl.appendChild(badge);
    }
    if (!fold || !rangeAt.has(li + 1)) code.appendChild(lineEl);
  }
  // apply ranges that start collapsed (their lines only exist after the loop)
  for (const r of ranges) {
    if (!collapsed.has(r.start)) continue;
    for (let k = r.start + 1; k <= r.end; k++) {
      const el = lineEls[k - 1];
      if (el) el.style.display = "none";
    }
  }
  pre.appendChild(code);
  wrapper.appendChild(pre);

  if (opts.copy !== false) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "mini-code-copy";
    button.textContent = "Copy";
    button.setAttribute("aria-label", "Copy code to clipboard");
    button.style.cssText = "position:sticky;float:right;top:0;font:inherit;font-size:11px;cursor:pointer;border:1px solid currentColor;border-radius:4px;background:transparent;color:inherit;padding:2px 6px";
    button.addEventListener("click", () => {
      const nav = (globalThis as any).navigator;
      if (nav?.clipboard?.writeText) { void nav.clipboard.writeText(m.source); button.textContent = "Copied"; return; }
      const ta = document.createElement("textarea");
      ta.value = m.source;
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); button.textContent = "Copied"; } catch { /* clipboard unavailable */ }
      ta.remove();
    });
    wrapper.appendChild(button);
  }
}

/**
 * Streaming code rendering: each push re-tokenizes only the changed suffix and
 * appends the new lines, so long streams stay cheap.
 */
export function createCodeStream(
  container: HTMLElement,
  options: { language?: string; theme?: string; lineNumbers?: boolean } = {},
): { push(chunk: string): void; flush(): void; destroy(): void } {
  const language = options.language ?? "text";
  const wrapper = document.createElement("div");
  container.appendChild(wrapper);
  let source = "";
  let state: IncrementalState | undefined;
  const render = (full: boolean) => {
    const result = tokenizeIncremental(source, language, full ? undefined : state);
    state = result.state;
    const model: CodeModel = {
      kind: "code", version: 1, metadata: options as Record<string, unknown>,
      source, language, tokens: result.tokens, lines: source.split("\n"),
    };
    paintCode(wrapper, model, { ...options, fold: false, copy: false });
  };
  return {
    push(chunk: string) { source += chunk; render(false); },
    flush() { render(true); },
    destroy() { wrapper.remove(); },
  };
}

export const codeModule: ModuleDescriptor = {
  id: "code",
  name: "MiniCode",
  version: "0.1.0-phase2",
  capabilities: ["render:html", "measure:intrinsic", "compose:embed"],
  supportedBackends: ["html"],
  parse(input: unknown, options?: unknown): CodeModel {
    const opts = (options ?? {}) as Record<string, unknown>;
    const lang = typeof opts.language === "string" ? opts.language : "text";
    const source = String(input ?? "");
    const annotate = opts.annotate as ((token: CodeToken) => string | undefined) | undefined;
    const tokens = tokenize(source, lang, annotate ? { annotate } : undefined);
    const lines = source.split("\n");
    return { kind: "code", version: 1, metadata: { ...opts }, source, language: lang, tokens, lines };
  },
  render(model: SemanticModel, ctx: RenderContext): RenderResult {
    const m = model as unknown as CodeModel;
    const opts = (model.metadata ?? {}) as Record<string, unknown>;
    const root: RenderNode = { id: "code-root", kind: "group", children: [] };
    const container = (ctx.container.element as HTMLElement);

    const wrapper = document.createElement("div");
    paintCode(wrapper, m, opts);
    container.appendChild(wrapper);

    const handle: RenderHandle = {
      id: root.id,
      update(input) {
        const newModel = codeModule.parse(input, { ...opts, language: m.language });
        paintCode(wrapper, newModel as unknown as CodeModel, opts);
      },
      destroy() { wrapper.remove(); },
    };
    return { handle, node: root };
  },
  measure(model, _ctx, _constraints?): MeasureResult {
    const m = model as unknown as CodeModel;
    const lines = m.lines.length;
    let maxLineLen = 0;
    for (const line of m.lines) maxLineLen = Math.max(maxLineLen, line.length);
    const w = maxLineLen * 8 + 60;
    const h = lines * 20 + 24;
    return { intrinsic: { width: w, height: h }, min: { width: 100, height: 20 }, bbox: { x: 0, y: 0, width: w, height: h } };
  },
};

register(codeModule);
export default codeModule;

export { tokenize, tokenizeIncremental, computeFoldRanges, getGrammar, listLanguages } from "./tokenizer.js";
export type { CodeModel, CodeToken, LanguageGrammar, Theme } from "./types.js";
export { getTheme, themes, themeToCss } from "./themes.js";
export { highlightCode } from "./highlight.js";
export { codeModule as miniCode };
