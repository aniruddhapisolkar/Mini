// MiniRender — shared text processing utilities (Phase 1, Jimbo)
// TextProcessor, Typography, sanitizeHtml. Used by MiniText, MiniCode, and cross-module embedding.


// ---- TextProcessor ----

export interface TextProcessorOptions {
  /** Collapse multiple whitespace into single space. Default: false. */
  collapseWhitespace?: boolean;
  /** Trim leading/trailing whitespace. Default: false. */
  trim?: boolean;
  /** Normalize line endings to \n. Default: true. */
  normalizeLineEndings?: boolean;
  /** Decode HTML entities (&amp; -> &). Default: false. */
  decodeEntities?: boolean;
}

export class TextProcessor {
  private opts: Required<TextProcessorOptions>;

  constructor(options: TextProcessorOptions = {}) {
    this.opts = {
      collapseWhitespace: options.collapseWhitespace ?? false,
      trim: options.trim ?? false,
      normalizeLineEndings: options.normalizeLineEndings ?? true,
      decodeEntities: options.decodeEntities ?? false,
    };
  }

  process(input: string): string {
    let s = input;
    if (this.opts.normalizeLineEndings) {
      s = s.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    }
    if (this.opts.decodeEntities) {
      s = decodeHtmlEntities(s);
    }
    if (this.opts.collapseWhitespace) {
      s = s.replace(/[^\S\n]+/g, " ");
    }
    if (this.opts.trim) {
      s = s.trim();
    }
    return s;
  }

  /** Static convenience. */
  static process(input: string, options?: TextProcessorOptions): string {
    return new TextProcessor(options).process(input);
  }

  /** Escape HTML special characters. */
  static escapeHtml(input: string): string {
    return input
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /** Normalize whitespace for measurement/layout (collapse runs, trim). */
  static normalizeWhitespace(input: string): string {
    return input.replace(/\s+/g, " ").trim();
  }
}

// ---- HTML entity decoding ----

const ENTITY_MAP: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00A0",
  copy: "©", reg: "®", trade: "™", hellip: "…", mdash: "—", ndash: "–",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([a-zA-Z]+));/g, (_m, dec, hex, name) => {
    if (dec || hex) {
      const value = dec ? parseInt(dec, 10) : parseInt(hex, 16);
      return value > 0 && value <= 0x10ffff && !(value >= 0xd800 && value <= 0xdfff)
        ? String.fromCodePoint(value) : "\uFFFD";
    }
    if (name && Object.hasOwn(ENTITY_MAP, name)) return ENTITY_MAP[name]!;
    return _m;
  });
}

// ---- sanitizeHtml ----

export interface SanitizeOptions {
  /** Allowed tags. Default: common safe tags. */
  allowedTags?: string[];
  /** Allowed attributes per tag. Default: limited safe attributes. */
  allowedAttrs?: Record<string, string[]>;
  /** Drop content of disallowed tags entirely (vs. keeping inner text). Default: false. */
  dropContent?: boolean;
}

const DEFAULT_ALLOWED_TAGS = [
  "p", "br", "hr", "h1", "h2", "h3", "h4", "h5", "h6",
  "strong", "em", "b", "i", "u", "s", "del", "ins", "mark", "sub", "sup", "code", "pre",
  "a", "img", "blockquote", "q", "cite",
  "ul", "ol", "li", "dl", "dt", "dd",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "colgroup", "col",
  "span", "div", "section", "article", "header", "footer", "nav", "main", "aside",
  "figure", "figcaption", "details", "summary",
];

const DEFAULT_ALLOWED_ATTRS: Record<string, string[]> = {
  a: ["href", "title", "target", "rel"],
  img: ["src", "alt", "title", "width", "height"],
  "*": ["class", "id", "lang", "dir"],
  td: ["colspan", "rowspan"],
  th: ["colspan", "rowspan", "scope"],
  col: ["span", "width"],
  ol: ["start", "type"],
};

/** Only relative URLs and ordinary navigational protocols are accepted. */
export function isSafeUrl(url: string): boolean {
  const normalized = url.replace(/[\u0000-\u0020\u007f]/g, "");
  const prefix = normalized.split(/[/?#]/, 1)[0] ?? "";
  if (!prefix.includes(":")) return true;
  return /^(?:https?|mailto|tel|ftp):/i.test(normalized);
}

const SAFE_TAGS = new Set(DEFAULT_ALLOWED_TAGS);
const DROP_TAGS = new Set(["script", "style", "iframe", "object", "form", "textarea", "select", "button", "svg", "math", "template", "noscript", "title", "xmp", "plaintext"]);
const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

export function sanitizeHtml(input: string, options: SanitizeOptions = {}): string {
  const tags = options.allowedTags ? new Set(options.allowedTags.map(t => t.toLowerCase())) : SAFE_TAGS;
  const attrs = options.allowedAttrs ?? DEFAULT_ALLOWED_ATTRS;
  // Scan whole quoted attribute values; reconstruct only recognized, inert HTML.
  const tokens = /<!--[\s\S]*?-->|<\/?([a-zA-Z][a-zA-Z0-9-]*)(?=[\s/>])((?:"[^"]*"|'[^']*'|[^'"<>])*)>|</g;
  const attribute = /\s+([a-zA-Z_][\w.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+)))?/gy;
  let result = "", pos = 0;
  const dropped: string[] = [];
  for (const match of input.matchAll(tokens)) {
    const start = match.index!;
    if (!dropped.length) result += input.slice(pos, start);
    pos = start + match[0].length;
    const name = match[1]?.toLowerCase();
    if (!name) {
      if (!dropped.length) {
        if (match[0] === "<") result += "&lt;";
        else {
          const content = match[0].slice(4, -3);
          if (!content.startsWith(">") && !content.startsWith("->") && !content.includes("--") && !content.endsWith("-")) result += match[0];
        }
      }
      continue;
    }
    const closing = match[0].startsWith("</");
    const allowed = SAFE_TAGS.has(name) && tags.has(name);
    if (closing && name === dropped.at(-1)) { dropped.pop(); continue; }
    if (!closing && !VOID_TAGS.has(name) && (DROP_TAGS.has(name) || (!allowed && options.dropContent))) {
      dropped.push(name); continue;
    }
    if (dropped.length || !allowed) continue;
    if (closing) { if (!VOID_TAGS.has(name)) result += `</${name}>`; continue; }
    let out = `<${name}`;
    const raw = match[2] ?? "";
    const seen = new Set<string>();
    attribute.lastIndex = 0;
    let attr: RegExpExecArray | null;
    while ((attr = attribute.exec(raw))) {
      const key = attr[1]!.toLowerCase();
      const safeNames = [...(DEFAULT_ALLOWED_ATTRS["*"] ?? []), ...(DEFAULT_ALLOWED_ATTRS[name] ?? [])];
      const requested = [...(attrs["*"] ?? []), ...(attrs[name] ?? [])];
      if (seen.has(key) || !safeNames.includes(key) || !requested.includes(key)) continue;
      seen.add(key);
      const val = attr[2] ?? attr[3] ?? attr[4] ?? "";
      if (key === "href" || key === "src") {
        // Decode before checking, then escape on output so references cannot be reinterpreted.
        const decoded = decodeHtmlEntities(val.replace(/&#([0-9]+|[xX][0-9a-fA-F]+);?/g, "&#$1;"));
        if (!isSafeUrl(decoded)) continue;
        out += ` ${key}="${TextProcessor.escapeHtml(decoded)}"`;
      } else {
        out += ` ${key}="${val.replace(/"/g, "&quot;")}"`;
      }
    }
    if (name === "a" && seen.has("target") && !seen.has("rel")) out += ' rel="noopener noreferrer"';
    result += out + (VOID_TAGS.has(name) && /\/\s*$/.test(raw) ? " />" : ">");
  }
  if (!dropped.length) result += input.slice(pos);
  return result;
}

// ---- Typography ----

export interface TypographyOptions {
  smartQuotes?: boolean;
  dashes?: boolean;
  ellipsis?: boolean;
  nonBreakingSpaces?: boolean;
}

export class Typography {
  private opts: Required<TypographyOptions>;

  constructor(options: TypographyOptions = {}) {
    this.opts = {
      smartQuotes: options.smartQuotes ?? true,
      dashes: options.dashes ?? true,
      ellipsis: options.ellipsis ?? true,
      nonBreakingSpaces: options.nonBreakingSpaces ?? false,
    };
  }

  apply(input: string): string {
    let s = input;
    if (this.opts.smartQuotes) s = applySmartQuotes(s);
    if (this.opts.dashes) s = applyDashes(s);
    if (this.opts.ellipsis) s = applyEllipsis(s);
    if (this.opts.nonBreakingSpaces) s = applyNonBreakingSpaces(s);
    return s;
  }

  static apply(input: string, options?: TypographyOptions): string {
    return new Typography(options).apply(input);
  }
}

function applySmartQuotes(input: string): string {
  // Simple heuristic: replace straight quotes with curly quotes
  let s = input;
  // Double quotes
  s = s.replace(/"(\w)/g, "“$1");
  s = s.replace(/(\w)"/g, "$1”");
  s = s.replace(/"(\s)/g, "“$1");
  // Single quotes / apostrophes
  s = s.replace(/'(\w)/g, "‘$1");
  s = s.replace(/(\w)'/g, "$1’");
  return s;
}

function applyDashes(input: string): string {
  let s = input;
  // Em dash: --- or -- with spaces
  s = s.replace(/---/g, "—");
  // En dash: -- (but not ---)
  s = s.replace(/--/g, "–");
  return s;
}

function applyEllipsis(input: string): string {
  return input.replace(/\.\.\./g, "…");
}

function applyNonBreakingSpaces(input: string): string {
  // Replace space before certain punctuation with non-breaking space
  return input.replace(/ ([:;!?])/g, "\u00A0$1");
}

// ---- TextMeasurer (canvas-based implementation) ----

import type { TextMetrics, FontSpec } from "../core/types.js";
import type { TextMeasurer } from "../core/interfaces.js";

export class CanvasTextMeasurer implements TextMeasurer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;

  private getContext(): CanvasRenderingContext2D {
    if (!this.ctx) {
      if (typeof document !== "undefined") {
        this.canvas = document.createElement("canvas");
        const c = this.canvas.getContext("2d");
        if (!c) throw new Error("Canvas 2D context unavailable");
        this.ctx = c;
      } else {
        throw new Error("CanvasTextMeasurer requires a DOM environment");
      }
    }
    return this.ctx!;
  }

  private setFont(font: FontSpec): void {
    const ctx = this.getContext();
    const style = font.style ?? "normal";
    const weight = font.weight ?? "normal";
    ctx.font = `${style} ${weight} ${font.size}px ${font.family}`;
  }

  measure(text: string, font: FontSpec): TextMetrics {
    this.setFont(font);
    const ctx = this.getContext();
    const m = ctx.measureText(text);
    const height = font.lineHeight ?? font.size * 1.2;
    return {
      width: m.width,
      height,
      ascent: m.actualBoundingBoxAscent ?? height * 0.8,
      descent: m.actualBoundingBoxDescent ?? height * 0.2,
      lineHeight: height,
    };
  }

  measureRange(text: string, font: FontSpec, start: number, end: number): TextMetrics {
    return this.measure(text.slice(start, end), font);
  }

  lineHeight(font: FontSpec): number {
    return font.lineHeight ?? font.size * 1.2;
  }

  wrap(text: string, font: FontSpec, maxWidth: number): string[] {
    const words = text.split(/(\s+)/);
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const test = current + word;
      const metrics = this.measure(test, font);
      if (metrics.width > maxWidth && current.length > 0) {
        lines.push(current.trimEnd());
        current = word.trimStart();
      } else {
        current = test;
      }
    }
    if (current.trim().length > 0) lines.push(current.trimEnd());
    if (lines.length === 0) lines.push("");
    return lines;
  }
}

// ---- Span helper ----

export interface Span {
  text: string;
  kind: string;
  range: [number, number];
  children?: Span[];
  style?: Record<string, string>;
}

export function createSpan(text: string, kind: string, start: number, end: number, children?: Span[], style?: Record<string, string>): Span {
  const s: Span = { text, kind, range: [start, end] };
  if (children) s.children = children;
  if (style) s.style = style;
  return s;
}

// ---- Export as a namespace-like object for convenience ----

export const Text = {
  Processor: TextProcessor,
  Typography,
  sanitizeHtml,
  CanvasTextMeasurer,
  createSpan,
  decodeHtmlEntities,
};
