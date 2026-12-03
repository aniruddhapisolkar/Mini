// MiniText — CommonMark 0.31.2 block + inline parser with GFM and Mini extensions.
// Block phase: container stack (document/blockquote/list/item/footnoteDef) with leaf blocks.
// Inline phase: delimiter stack for emphasis, bracket stack for links/images.

import type { BlockNode, InlineNode, LinkReference, TextDocument } from "./types.js";
import { HTML5_ENTITIES } from "./entities.js";

export interface ParseOptions {
  gfm?: boolean;
  footnotes?: boolean;
  callouts?: boolean;
  extensions?: boolean;
}

const DEFAULT_OPTS: Required<ParseOptions> = { gfm: true, footnotes: true, callouts: true, extensions: true };
type Opts = Required<ParseOptions>;

// ---------- character classes ----------

const RE_WS = /[\t\n\v\f\r \u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/;
const RE_PUNCT = /[\p{P}\p{S}]/u;
const RE_ESCAPABLE = /[!-\/:-@\[-`{-~]/;
const isWs = (c: string): boolean => c === "" || c === "" || RE_WS.test(c);
const isPunct = (c: string): boolean => c !== "" && RE_PUNCT.test(c);

const RE_ENTITY = /&(?:#([0-9]{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z][a-zA-Z0-9]{1,31}));/g;

function decodeEntities(s: string): string {
  if (s.indexOf("&") === -1) return s;
  return s.replace(RE_ENTITY, (m, dec, hex, name) => {
    if (name !== undefined) return HTML5_ENTITIES[name] ?? m;
    const cp = dec !== undefined ? parseInt(dec, 10) : parseInt(hex, 16);
    if (cp === 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return "\uFFFD";
    return String.fromCodePoint(cp);
  });
}

function unescapeString(s: string): string {
  return decodeEntities(s.indexOf("\\") === -1 ? s : s.replace(/\\([!-\/:-@\[-`{-~])/g, "$1"));
}

function normalizeLabel(s: string): string {
  return s.trim().replace(/[ \t\r\n]+/g, " ").toLowerCase().toUpperCase();
}

// ---------- link destination / title / reference definitions ----------

function parseDestination(text: string, pos: number): { dest: string; end: number } | null {
  if (text[pos] === "<") {
    let i = pos + 1;
    while (i < text.length) {
      const c = text[i]!;
      if (c === "\n") return null;
      if (c === "\\" && i + 1 < text.length && RE_ESCAPABLE.test(text[i + 1]!)) { i += 2; continue; }
      if (c === "<") return null;
      if (c === ">") return { dest: text.slice(pos + 1, i), end: i + 1 };
      i++;
    }
    return null;
  }
  let i = pos;
  let depth = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (c === "\\" && i + 1 < text.length && RE_ESCAPABLE.test(text[i + 1]!)) { i += 2; continue; }
    if (c === "(") { depth++; i++; continue; }
    if (c === ")") { if (depth === 0) break; depth--; i++; continue; }
    if (c <= " " || c === "\u007f") break;
    i++;
  }
  if (depth !== 0) return null;
  return { dest: text.slice(pos, i), end: i };
}

function parseTitle(text: string, pos: number): { title: string; end: number } | null {
  const open = text[pos];
  if (open !== '"' && open !== "'" && open !== "(") return null;
  const close = open === "(" ? ")" : open;
  let i = pos + 1;
  while (i < text.length) {
    const c = text[i]!;
    if (c === "\\" && i + 1 < text.length && RE_ESCAPABLE.test(text[i + 1]!)) { i += 2; continue; }
    if (c === close) return { title: text.slice(pos + 1, i), end: i + 1 };
    if (c === open) return null;
    if (c === "\n" && text[i + 1] === "\n") return null;
    i++;
  }
  return null;
}

function findLabelEnd(text: string, pos: number): number {
  // text[pos] === "["; returns index of matching "]" or -1
  let depth = 0;
  let i = pos;
  while (i < text.length) {
    const c = text[i]!;
    if (c === "\\") { i += 2; continue; }
    if (c === "[") depth++;
    else if (c === "]") { depth--; if (depth === 0) return i; }
    i++;
  }
  return -1;
}

/** Strip leading link reference definitions from paragraph content. */
function parseRefDefs(content: string, refs: Map<string, LinkReference>): string {
  let pos = 0;
  for (;;) {
    const m = content.slice(pos).match(/^ {0,3}\[((?:[^\[\]\\]|\\.){1,999})\]:[ \t]*(?:\n[ \t]*)?/);
    if (!m) break;
    const destStart = pos + m[0].length;
    const d = parseDestination(content, destStart);
    if (!d) break;
    if (d.end === destStart && content[destStart] !== "<") break; // destination required
    const p = d.end;
    const ws = content.slice(p).match(/^[ \t]*(?:\n[ \t]*)?/)?.[0] ?? "";
    const afterWs = p + ws.length;
    let title: string | undefined;
    let end = -1;
    const t = ws.length > 0 ? parseTitle(content, afterWs) : null;
    if (t && /^[ \t]*(?:\n|$)/.test(content.slice(t.end))) { title = t.title; end = t.end; }
    if (end === -1) {
      if (!/^[ \t]*(?:\n|$)/.test(content.slice(p))) break;
      end = p;
    }
    const key = normalizeLabel(m[1]!);
    if (!key) break; // a label must contain a non-whitespace character
    if (!refs.has(key)) {
      refs.set(key, title !== undefined
        ? { label: m[1]!, url: unescapeString(d.dest), title: unescapeString(title) }
        : { label: m[1]!, url: unescapeString(d.dest) });
    }
    pos = end + (content.slice(end).match(/^[ \t]*\n?/)?.[0].length ?? 0);
  }
  return content.slice(pos);
}

// ---------- inline parsing ----------

interface IN { n: InlineNode; prev: IN | null; next: IN | null; delim: boolean }

class NodeList {
  head: IN | null = null;
  tail: IN | null = null;
  append(n: InlineNode, delim = false): IN {
    const x: IN = { n, prev: this.tail, next: null, delim };
    if (this.tail) this.tail.next = x; else this.head = x;
    this.tail = x;
    return x;
  }
  appendText(v: string): IN {
    const t = this.tail;
    if (t && !t.delim && t.n.type === "text") { t.n.value += v; return t; }
    return this.append({ type: "text", value: v });
  }
  remove(x: IN): void {
    if (x.prev) x.prev.next = x.next; else this.head = x.next;
    if (x.next) x.next.prev = x.prev; else this.tail = x.prev;
    x.prev = null; x.next = null;
  }
  /** Move every node after `from` (exclusive) into a new array, detaching them. */
  takeAfter(from: IN | null): InlineNode[] {
    const out: InlineNode[] = [];
    let cur = from ? from.next : this.head;
    const start = cur;
    while (cur) { out.push(cur.n); cur = cur.next; }
    if (start) {
      if (start.prev) start.prev.next = null; else this.head = null;
      this.tail = start.prev;
      let c: IN | null = start;
      while (c) { const nx: IN | null = c.next; c.prev = null; c.next = null; c = nx; }
    }
    return out;
  }
  toArray(): InlineNode[] {
    const out: InlineNode[] = [];
    let cur = this.head;
    while (cur) { out.push(cur.n); cur = cur.next; }
    return mergeText(out);
  }
}

function mergeText(nodes: InlineNode[]): InlineNode[] {
  const out: InlineNode[] = [];
  for (const n of nodes) {
    const last = out[out.length - 1];
    if (n.type === "text" && n.value === "") continue;
    if (n.type === "text" && last && last.type === "text") last.value += n.value;
    else out.push(n);
  }
  return out;
}

function plainText(nodes: InlineNode[]): string {
  let s = "";
  for (const n of nodes) {
    switch (n.type) {
      case "text": case "code": s += n.value; break;
      case "softbreak": case "hardbreak": s += "\n"; break;
      case "autolink": s += n.href.replace(/^mailto:/, ""); break;
      case "image": s += n.alt; break;
      case "rawHtml": case "footnoteRef": break;
      default: if ("children" in n) s += plainText(n.children); break;
    }
  }
  return s;
}

interface Delim {
  cc: string;
  num: number;
  orig: number;
  node: IN;
  canOpen: boolean;
  canClose: boolean;
  prev: Delim | null;
  next: Delim | null;
}

interface Bracket {
  node: IN;
  image: boolean;
  active: boolean;
  delimBottom: Delim | null;
  start: number; // index of "[" in text (or of "!" for images)
}

const RE_AUTOLINK_URI = /^<[A-Za-z][A-Za-z0-9.+-]{1,31}:[^<>\x00-\x20]*>/;
const RE_AUTOLINK_EMAIL = /^<[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*>/;
const RE_OPEN_TAG = /^<[A-Za-z][A-Za-z0-9-]*(?:[ \t\n]+[a-zA-Z_:][a-zA-Z0-9_.:-]*(?:[ \t\n]*=[ \t\n]*(?:[^ \t\n"'=<>`]+|'[^']*'|"[^"]*"))?)*[ \t\n]*\/?>/;
const RE_CLOSE_TAG = /^<\/[A-Za-z][A-Za-z0-9-]*[ \t\n]*>/;
const RE_COMMENT = /^<!-->|<!--->|^<!--(?:[^-]|-[^-]|--[^>])*-->/;
const RE_PI = /^<\?[\s\S]*?\?>/;
const RE_DECL = /^<![A-Z][^>]*>/;
const RE_CDATA = /^<!\[CDATA\[[\s\S]*?\]\]>/;
const RE_SPECIAL = /[\n\\`&<\[!\]*_~=^]/;
const RE_BARE_LINK = /(?:https?:\/\/|www\.)[^\s<]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

function splitBare(v: string): InlineNode[] {
  const out: InlineNode[] = [];
  let last = 0;
  RE_BARE_LINK.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = RE_BARE_LINK.exec(v))) {
    let t = m[0].replace(/[?!.,:;*_~'"]+$/, "");
    const opens = (t.match(/\(/g) ?? []).length;
    let closes = (t.match(/\)/g) ?? []).length;
    while (closes > opens && t.endsWith(")")) { t = t.slice(0, -1); closes--; }
    if (!t) continue;
    const isEmail = !/^(https?:\/\/|www\.)/.test(t);
    if (m.index > last) out.push({ type: "text", value: v.slice(last, m.index) });
    const href = isEmail ? "mailto:" + t : t.startsWith("www.") ? "http://" + t : t;
    out.push({ type: "autolink", href, isEmail });
    last = m.index + t.length;
    RE_BARE_LINK.lastIndex = last;
  }
  if (last < v.length) out.push({ type: "text", value: v.slice(last) });
  return out;
}

function applyBareAutolinks(nodes: InlineNode[]): InlineNode[] {
  const out: InlineNode[] = [];
  for (const n of nodes) {
    if (n.type === "text") out.push(...splitBare(n.value));
    else if ("children" in n && n.type !== "link") out.push({ ...n, children: applyBareAutolinks(n.children) } as InlineNode);
    else out.push(n);
  }
  return out;
}

export function parseInlines(
  text: string,
  opts: Required<ParseOptions> = DEFAULT_OPTS,
  refs: Map<string, LinkReference> = new Map(),
): InlineNode[] {
  const nl = new NodeList();
  let dHead: Delim | null = null;
  let dTail: Delim | null = null;
  const brackets: Bracket[] = [];
  const n = text.length;
  let pos = 0;

  const pushDelim = (d: Delim): void => {
    d.prev = dTail; d.next = null;
    if (dTail) dTail.next = d; else dHead = d;
    dTail = d;
  };
  const removeDelim = (d: Delim): void => {
    if (d.prev) d.prev.next = d.next; else dHead = d.next;
    if (d.next) d.next.prev = d.prev; else dTail = d.prev;
  };

  const wrapNodes = (opener: Delim, closer: Delim, count: number): void => {
    const children: InlineNode[] = [];
    let cur = opener.node.next;
    while (cur && cur !== closer.node) { children.push(cur.n); cur = cur.next; }
    const inner = mergeText(children);
    let node: InlineNode;
    if (opener.cc === "~") node = count === 2 ? { type: "strikethrough", children: inner } : { type: "subscript", children: inner };
    else if (opener.cc === "=") node = { type: "highlight", children: inner };
    else if (opener.cc === "^") node = { type: "superscript", children: inner };
    else node = count === 2 ? { type: "strong", children: inner } : { type: "emphasis", children: inner };
    // detach the nodes between opener and closer, insert the container in their place
    const before = opener.node;
    const after = closer.node;
    let c: IN | null = before.next;
    while (c && c !== after) { const nx = c.next; c.prev = null; c.next = null; c = nx; }
    const container: IN = { n: node, prev: before, next: after, delim: false };
    before.next = container;
    after.prev = container;
  };

  const processEmphasis = (bottom: Delim | null): void => {
    const openersBottom = new Map<string, Delim | null>();
    let closer: Delim | null = bottom ? bottom.next : dHead;
    while (closer !== null) {
      if (!closer.canClose) { closer = closer.next; continue; }
      const oldCloser = closer;
      const key = closer.cc + (closer.canOpen ? 3 : 0) + (closer.orig % 3);
      const limit = openersBottom.has(key) ? openersBottom.get(key)! : bottom;
      let opener: Delim | null = closer.prev;
      let found = false;
      const ext = closer.cc !== "*" && closer.cc !== "_";
      while (opener !== null && opener !== bottom && opener !== limit) {
        const odd = (closer.canOpen || opener.canClose) && closer.orig % 3 !== 0 && (opener.orig + closer.orig) % 3 === 0;
        if (opener.cc === closer.cc && opener.canOpen && !odd && (!ext || opener.num === closer.num)) { found = true; break; }
        opener = opener.prev;
      }
      if (!found) {
        const next = closer.next;
        if (!closer.canOpen) removeDelim(closer);
        openersBottom.set(key, oldCloser.prev);
        closer = next;
        continue;
      }
      const op = opener!;
      const use = ext ? closer.num : closer.num >= 2 && op.num >= 2 ? 2 : 1;
      wrapNodes(op, closer, use);
      let tmp = op.next;
      while (tmp && tmp !== closer) { const nx = tmp.next; removeDelim(tmp); tmp = nx; }
      op.num -= use;
      closer.num -= use;
      if (op.num === 0) { removeDelim(op); nl.remove(op.node); }
      else (op.node.n as { value: string }).value = (op.node.n as { value: string }).value.slice(0, -use);
      if (closer.num === 0) { const nx = closer.next; removeDelim(closer); nl.remove(closer.node); closer = nx; }
      else (closer.node.n as { value: string }).value = (closer.node.n as { value: string }).value.slice(use);
    }
  };

  const appendNode = (node: InlineNode): void => { nl.append(node); };

  while (pos < n) {
    const c = text.charAt(pos);

    if (c === "\n") {
      const last = nl.tail;
      if (last && last.n.type === "text" && last.n.value.endsWith(" ")) {
        const hard = last.n.value.endsWith("  ");
        last.n.value = last.n.value.replace(/ +$/, "");
        appendNode({ type: hard ? "hardbreak" : "softbreak" });
      } else {
        appendNode({ type: "softbreak" });
      }
      pos++;
      continue;
    }

    if (c === "\\") {
      const next = text.charAt(pos + 1);
      if (next === "\n") { appendNode({ type: "hardbreak" }); pos += 2; continue; }
      if (RE_ESCAPABLE.test(next)) { nl.appendText(next); pos += 2; continue; }
      nl.appendText("\\");
      pos++;
      continue;
    }

    if (c === "`") {
      let ticks = 0;
      while (text.charAt(pos + ticks) === "`") ticks++;
      let search = pos + ticks;
      let closeAt = -1;
      for (;;) {
        const idx = text.indexOf("`".repeat(ticks), search);
        if (idx === -1) break;
        let before = idx;
        while (before > 0 && text.charAt(before - 1) === "`") before--;
        let after = idx + ticks;
        while (text.charAt(after) === "`") after++;
        if (after - before === ticks) { closeAt = idx; break; }
        search = after;
      }
      if (closeAt === -1) { nl.appendText("`".repeat(ticks)); pos += ticks; continue; }
      let code = text.slice(pos + ticks, closeAt).replace(/\n/g, " ");
      if (code.length >= 2 && code.startsWith(" ") && code.endsWith(" ") && /\S/.test(code)) code = code.slice(1, -1);
      appendNode({ type: "code", value: code });
      pos = closeAt + ticks;
      continue;
    }

    if (c === "&") {
      RE_ENTITY.lastIndex = 0;
      const m = RE_ENTITY.exec(text.slice(pos));
      if (m && m.index === 0) {
        nl.appendText(decodeEntities(m[0]));
        pos += m[0].length;
        continue;
      }
      nl.appendText("&");
      pos++;
      continue;
    }

    if (c === "<") {
      const rest = text.slice(pos);
      const uri = rest.match(RE_AUTOLINK_URI);
      if (uri) {
        const dest = uri[0].slice(1, -1);
        appendNode({ type: "autolink", href: dest, isEmail: false });
        pos += uri[0].length;
        continue;
      }
      const mail = rest.match(RE_AUTOLINK_EMAIL);
      if (mail) {
        const addr = mail[0].slice(1, -1);
        appendNode({ type: "autolink", href: "mailto:" + addr, isEmail: true });
        pos += mail[0].length;
        continue;
      }
      const html = rest.match(RE_OPEN_TAG) ?? rest.match(RE_CLOSE_TAG) ?? rest.match(RE_COMMENT)
        ?? rest.match(RE_PI) ?? rest.match(RE_DECL) ?? rest.match(RE_CDATA);
      if (html) {
        appendNode({ type: "rawHtml", value: html[0] });
        pos += html[0].length;
        continue;
      }
      nl.appendText("<");
      pos++;
      continue;
    }

    if (c === "!" && text.charAt(pos + 1) === "[") {
      const node = nl.append({ type: "text", value: "![" }, true);
      brackets.push({ node, image: true, active: true, delimBottom: dTail, start: pos + 1 });
      pos += 2;
      continue;
    }

    if (c === "[") {
      if (opts.footnotes) {
        const fm = text.slice(pos).match(/^\[\^([^\]\s]+)\]/);
        if (fm) { appendNode({ type: "footnoteRef", id: fm[1]! }); pos += fm[0].length; continue; }
      }
      const node = nl.append({ type: "text", value: "[" }, true);
      brackets.push({ node, image: false, active: true, delimBottom: dTail, start: pos });
      pos++;
      continue;
    }

    if (c === "]") {
      pos++;
      const br = brackets.pop();
      if (!br || !br.active) { nl.appendText("]"); continue; }
      const label = text.slice(br.start + 1, pos - 1);
      let dest: string | null = null;
      let title: string | undefined;
      let end = -1;
      if (text.charAt(pos) === "(") {
        let i = pos + 1;
        const skipWs = (from: number): number => from + (text.slice(from).match(/^[ \t\n]*/)?.[0].length ?? 0);
        const d = parseDestination(text, skipWs(i));
        if (d) {
          const afterDest = skipWs(d.end);
          const t = parseTitle(text, afterDest);
          if (t) {
            const close = skipWs(t.end);
            if (text.charAt(close) === ")") { dest = d.dest; title = t.title; end = close + 1; }
          } else if (text.charAt(afterDest) === ")") {
            dest = d.dest; end = afterDest + 1;
          }
        }
      }
      if (dest === null) {
        let refLabel = label;
        let refEnd = pos;
        if (text.charAt(pos) === "[") {
          const close = findLabelEnd(text, pos);
          if (close !== -1) {
            const inner = text.slice(pos + 1, close);
            if (inner.trim() !== "") refLabel = inner;
            refEnd = close + 1;
          }
        }
        const ref = refs.get(normalizeLabel(refLabel));
        if (ref) { dest = ref.url; title = ref.title; end = refEnd; }
      }
      if (dest === null) { nl.appendText("]"); continue; }
      pos = end;
      processEmphasis(br.delimBottom);
      // emphasis cannot span a link boundary: drop delimiters opened inside the link
      while (dTail !== null && dTail !== br.delimBottom) removeDelim(dTail);
      const children = nl.takeAfter(br.node);
      nl.remove(br.node);
      if (!br.image) for (const b of brackets) if (!b.image) b.active = false;
      const url = unescapeString(dest);
      const ttl = title !== undefined ? unescapeString(title) : undefined;
      if (br.image) {
        const alt = plainText(children);
        appendNode(ttl !== undefined ? { type: "image", src: url, alt, title: ttl } : { type: "image", src: url, alt });
      } else {
        appendNode(ttl !== undefined ? { type: "link", href: url, title: ttl, children } : { type: "link", href: url, children });
      }
      continue;
    }

    if (c === "*" || c === "_" || c === "~" || c === "=" || c === "^") {
      let num = 1;
      while (text.charAt(pos + num) === c) num++;
      const before = pos > 0 ? text.charAt(pos - 1) : "\n";
      const after = pos + num < n ? text.charAt(pos + num) : "\n";
      const leftFlanking = !isWs(after) && (!isPunct(after) || isWs(before) || isPunct(before));
      const rightFlanking = !isWs(before) && (!isPunct(before) || isWs(after) || isPunct(after));
      let canOpen: boolean;
      let canClose: boolean;
      if (c === "*") { canOpen = leftFlanking; canClose = rightFlanking; }
      else if (c === "_") {
        canOpen = leftFlanking && (!rightFlanking || isPunct(before));
        canClose = rightFlanking && (!leftFlanking || isPunct(after));
      } else { canOpen = leftFlanking; canClose = rightFlanking; }
      let usable = true;
      if (c === "~") usable = num === 2 ? opts.gfm : num === 1 && opts.extensions;
      else if (c === "=") usable = num === 2 && opts.extensions;
      else if (c === "^") usable = num === 1 && opts.extensions;
      if (!usable) { nl.appendText(c.repeat(num)); pos += num; continue; }
      const node = nl.append({ type: "text", value: c.repeat(num) }, true);
      pushDelim({ cc: c, num, orig: num, node, canOpen, canClose, prev: null, next: null });
      pos += num;
      continue;
    }

    // plain text run
    let j = pos + 1;
    while (j < n && !RE_SPECIAL.test(text.charAt(j))) j++;
    nl.appendText(text.slice(pos, j));
    pos = j;
  }

  processEmphasis(null);
  let out = nl.toArray();
  if (opts.gfm) out = applyBareAutolinks(out);
  return out;
}

// ---------- block parsing ----------

interface ListData {
  type: "bullet" | "ordered";
  marker: string;
  bulletChar: string;
  delimiter: string;
  start: number;
  padding: number;
}

interface Blk {
  type: string;
  open: boolean;
  lastLineBlank: boolean;
  children: Blk[];
  parent: Blk | null;
  stringContent: string;
  listData?: ListData;
  htmlBlockType?: number;
  isFenced?: boolean;
  fenceChar?: string;
  fenceLength?: number;
  fenceOffset?: number;
  info?: string;
  level?: number;
  id?: string;
  padding?: number;
  tight?: boolean;
}

function makeBlk(type: string, parent: Blk | null): Blk {
  return { type, open: true, lastLineBlank: false, children: [], parent, stringContent: "" };
}

const canContain = (container: string, tag: string): boolean => {
  switch (container) {
    case "document": case "blockquote": case "item": case "footnoteDef": return tag !== "item";
    case "list": return tag === "item";
    default: return false;
  }
};
const ACCEPTS_LINES = new Set(["paragraph", "code_block", "html_block"]);

const RE_THEMATIC = /^ {0,3}([-_*])(?:[ \t]*\1){2,}[ \t]*$/;
const RE_ATX = /^#{1,6}(?:[ \t]+|$)/;
const RE_SETEXT = /^ {0,3}(=+|-+)[ \t]*$/;
const RE_FENCE = /^(`{3,}(?!.*`)|~{3,})/;
const RE_CLOSING_FENCE = /^(?:`{3,}|~{3,})[ \t]*$/;
const RE_BULLET = /^([-+*])/;
const RE_ORDERED = /^(\d{1,9})([.)])/;
const RE_FOOTNOTE = /^\[\^([^\]\s]+)\]:(?:[ \t]|$)/;

const BLOCK_TAGS = "address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h1|h2|h3|h4|h5|h6|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|search|section|summary|table|tbody|td|tfoot|th|thead|title|tr|track|ul";
const RE_HTML_OPEN: Array<RegExp | null> = [
  null,
  /^<(?:script|pre|textarea|style)(?:[ \t\r\n]|$|>)/i,
  /^<!--/,
  /^<\?/,
  /^<![A-Za-z]/,
  /^<!\[CDATA\[/,
  new RegExp("^</?(" + BLOCK_TAGS + ")(?:[ \\t\\r\\n]|/?>|$)", "i"),
  new RegExp("^(?:" + RE_OPEN_TAG.source.replace(/^\^/, "") + "|" + RE_CLOSE_TAG.source.replace(/^\^/, "") + ")[ \\t\\r\\n]*$"),
];
const RE_HTML_CLOSE: Array<RegExp | null> = [null, /<\/(?:script|pre|textarea|style)>/i, /-->/, /\?>/, />/, /\]\]>/];

class BlockParser {
  doc: Blk;
  tip: Blk;
  oldtip: Blk;
  lastMatchedContainer: Blk;
  line = "";
  offset = 0;
  column = 0;
  blank = false;
  partiallyConsumedTab = false;
  firstNonspace = 0;
  firstNonspaceColumn = 0;
  indent = 0;
  allClosed = true;
  lastLineBlank = false;

  constructor(readonly opts: Opts, readonly refs: Map<string, LinkReference>) {
    this.doc = makeBlk("document", null);
    this.tip = this.doc;
    this.oldtip = this.doc;
    this.lastMatchedContainer = this.doc;
  }

  peek(): string { return this.line.charAt(this.offset); }

  findNextNonspace(): void {
    const line = this.line;
    let i = this.offset;
    let cols = this.column;
    let c = "";
    for (;;) {
      c = line.charAt(i);
      if (c === " ") { i++; cols++; }
      else if (c === "\t") { i++; cols += 4 - (cols % 4); }
      else break;
    }
    this.blank = c === "";
    this.firstNonspace = i;
    this.firstNonspaceColumn = cols;
    this.indent = this.firstNonspaceColumn - this.column;
  }

  advanceNextNonspace(): void {
    this.offset = this.firstNonspace;
    this.column = this.firstNonspaceColumn;
    this.partiallyConsumedTab = false;
  }

  advanceOffset(count: number, columns: boolean): void {
    const line = this.line;
    while (count > 0) {
      const c = line.charAt(this.offset);
      if (c === "") break;
      if (c === "\t") {
        const charsToTab = 4 - (this.column % 4);
        const adv = Math.min(charsToTab, count);
        if (columns) {
          this.column += adv;
          this.offset += 1;
          this.partiallyConsumedTab = false;
        } else {
          this.partiallyConsumedTab = charsToTab > count;
          this.column += adv;
          this.offset += this.partiallyConsumedTab ? 0 : 1;
        }
        count -= adv;
      } else {
        this.offset += 1;
        this.column += 1;
        this.partiallyConsumedTab = false;
        count -= 1;
      }
    }
  }

  /** Consume the rest of the current line. */
  advanceToEnd(): void {
    this.offset = this.line.length;
    this.partiallyConsumedTab = false;
  }

  addLine(): void {
    if (this.partiallyConsumedTab) {
      this.offset += 1;
      this.tip.stringContent += " ".repeat(4 - (this.column % 4));
    }
    this.tip.stringContent += this.line.slice(this.offset) + "\n";
  }

  addChild(type: string): Blk {
    while (!canContain(this.tip.type, type)) this.finalize(this.tip);
    const c = makeBlk(type, this.tip);
    this.tip.children.push(c);
    this.tip = c;
    return c;
  }

  finalize(block: Blk): void {
    block.open = false;
    if (block.type === "list") finalizeList(block);
    this.tip = block.parent ?? this.doc;
  }

  closeUnmatchedBlocks(): void {
    if (!this.allClosed) {
      while (this.oldtip !== this.lastMatchedContainer) {
        const parent = this.oldtip.parent!;
        this.finalize(this.oldtip);
        this.oldtip = parent;
      }
      this.allClosed = true;
    }
  }

  finish(): void {
    while (this.tip !== this.doc) this.finalize(this.tip);
    this.doc.open = false;
  }

  // ---- continuation ----
  continueBlock(container: Blk): number {
    switch (container.type) {
      case "blockquote":
        if (this.indent < 4 && this.line.charAt(this.firstNonspace) === ">") {
          this.advanceNextNonspace();
          this.advanceOffset(1, false);
          if (this.peek() === " ") this.advanceOffset(1, true);
          return 0;
        }
        return 1;
      case "list":
        return 0;
      case "item":
      case "footnoteDef": {
        const padding = container.type === "item" ? container.listData!.padding : container.padding!;
        if (this.blank) {
          if (container.children.length === 0) return 1;
          this.advanceNextNonspace();
        } else if (this.indent >= padding) {
          this.advanceOffset(padding, false);
        } else return 1;
        return 0;
      }
      case "paragraph":
        return this.blank ? 1 : 0;
      case "code_block":
        if (container.isFenced) {
          const rest = this.line.slice(this.firstNonspace);
          const m = this.indent <= 3 && rest.charAt(0) === container.fenceChar ? rest.match(RE_CLOSING_FENCE) : null;
          if (m && m[0].length >= container.fenceLength!) {
            for (let cont: Blk | null = container; cont; cont = cont.parent) cont.lastLineBlank = false;
            this.finalize(container);
            return 2;
          }
          let i = container.fenceOffset!;
          while (i > 0 && (this.peek() === " " || this.peek() === "\t")) { this.advanceOffset(1, true); i--; }
        } else {
          if (this.indent >= 4) this.advanceOffset(4, true);
          else if (this.blank) this.advanceNextNonspace();
          else return 1;
        }
        return 0;
      case "html_block":
        return this.blank && (container.htmlBlockType === 6 || container.htmlBlockType === 7) ? 1 : 0;
      default:
        return 1;
    }
  }

  // ---- block starts ----
  startBlockquote(): number {
    if (this.indent < 4 && this.line.charAt(this.firstNonspace) === ">") {
      this.advanceNextNonspace();
      this.advanceOffset(1, false);
      if (this.peek() === " ") this.advanceOffset(1, true);
      this.closeUnmatchedBlocks();
      this.addChild("blockquote");
      return 1;
    }
    return 0;
  }

  startAtx(): number {
    if (this.indent >= 4) return 0;
    const m = this.line.slice(this.firstNonspace).match(RE_ATX);
    if (!m) return 0;
    this.advanceNextNonspace();
    this.advanceOffset(m[0].length, false);
    this.closeUnmatchedBlocks();
    const container = this.addChild("heading");
    container.level = m[0].trim().length;
    let content = this.line.slice(this.offset);
    if (/^[ \t]*#+[ \t]*$/.test(content)) content = "";
    else content = content.replace(/(?<!\\)[ \t]+#+[ \t]*$/, "");
    container.stringContent = content;
    this.advanceToEnd();
    return 2;
  }

  startFence(): number {
    if (this.indent >= 4) return 0;
    const m = this.line.slice(this.firstNonspace).match(RE_FENCE);
    if (!m) return 0;
    this.closeUnmatchedBlocks();
    const container = this.addChild("code_block");
    container.isFenced = true;
    container.fenceLength = m[0].length;
    container.fenceChar = m[0].charAt(0);
    container.fenceOffset = this.indent;
    this.advanceNextNonspace();
    this.advanceOffset(m[0].length, false);
    return 2;
  }

  startHtmlBlock(container: Blk): number {
    if (this.indent >= 4 || this.line.charAt(this.firstNonspace) !== "<") return 0;
    const s = this.line.slice(this.firstNonspace);
    for (let t = 1; t <= 7; t++) {
      if (!RE_HTML_OPEN[t]!.test(s)) continue;
      if (t === 7 && (container.type === "paragraph" || (!this.allClosed && !this.blank && this.tip.type === "paragraph"))) continue;
      this.closeUnmatchedBlocks();
      const b = this.addChild("html_block");
      b.htmlBlockType = t;
      return 2;
    }
    return 0;
  }

  startSetext(container: Blk): number {
    if (this.indent >= 4 || container.type !== "paragraph") return 0;
    const m = this.line.slice(this.firstNonspace).match(RE_SETEXT);
    if (!m) return 0;
    this.closeUnmatchedBlocks();
    const content = parseRefDefs(container.stringContent, this.refs);
    if (content.trim() === "") {
      // paragraph was only reference definitions: drop it and start a new paragraph
      const parent = container.parent!;
      parent.children.pop();
      this.tip = parent;
      this.oldtip = parent;
      this.allClosed = true;
      this.lastMatchedContainer = parent;
      const p = this.addChild("paragraph");
      this.advanceNextNonspace();
      this.addLine();
      this.advanceToEnd();
      void p;
      return 2;
    }
    const heading = makeBlk("heading", container.parent);
    heading.level = m[0][0] === "=" ? 1 : 2;
    heading.stringContent = content;
    const siblings = container.parent!.children;
    siblings[siblings.indexOf(container)] = heading;
    heading.parent = container.parent;
    this.tip = heading;
    this.advanceToEnd();
    return 2;
  }

  startThematic(): number {
    if (this.indent >= 4) return 0;
    if (!RE_THEMATIC.test(this.line.slice(this.firstNonspace))) return 0;
    this.closeUnmatchedBlocks();
    this.addChild("thematic_break");
    this.advanceToEnd();
    return 2;
  }

  startFootnote(container: Blk): number {
    if (!this.opts.footnotes || this.indent >= 4 || container.type === "paragraph") return 0;
    const m = this.line.slice(this.firstNonspace).match(RE_FOOTNOTE);
    if (!m) return 0;
    this.closeUnmatchedBlocks();
    const b = this.addChild("footnoteDef");
    b.id = m[1]!;
    b.padding = m[0].length + 1;
    this.advanceNextNonspace();
    this.advanceOffset(m[0].length, false);
    this.advanceOffset(1, false);
    return 1;
  }

  startListItem(container: Blk): number {
    if (this.indent >= 4) return 0;
    const rest = this.line.slice(this.firstNonspace);
    let type: "bullet" | "ordered";
    let marker: string;
    let bulletChar = "";
    let delimiter = "";
    let start = 1;
    let m = rest.match(RE_BULLET);
    if (m) { type = "bullet"; marker = m[0]; bulletChar = m[0]; }
    else {
      m = rest.match(RE_ORDERED);
      if (!m) return 0;
      if (container.type === "paragraph" && m[1] !== "1") return 0;
      type = "ordered"; marker = m[0]; start = parseInt(m[1]!, 10); delimiter = m[2]!;
    }
    const nextc = this.line.charAt(this.firstNonspace + marker.length);
    if (!(nextc === " " || nextc === "\t" || nextc === "")) return 0;
    if (container.type === "paragraph" && !/\S/.test(this.line.slice(this.firstNonspace + marker.length))) return 0;
    const data: ListData = { type, marker, bulletChar, delimiter, start, padding: 0 };
    const markerIndent = this.indent;
    const markerStart = this.firstNonspace;
    const markerStartCol = this.firstNonspaceColumn;
    this.closeUnmatchedBlocks();
    if (this.tip.type !== "list" || !listsMatch(this.tip.listData!, data)) {
      const list = this.addChild("list");
      list.listData = data;
    }
    const item = this.addChild("item");
    item.listData = data;
    // padding
    this.offset = markerStart + marker.length;
    this.column = markerStartCol + marker.length;
    this.partiallyConsumedTab = false;
    const spaces = (this.line.slice(this.offset).match(/^ */)?.[0].length) ?? 0;
    const tail = this.line.slice(this.offset + spaces);
    if (spaces >= 5 || tail === "" || tail.charAt(0) === "\t") {
      // blank first line, tab, or 5+ spaces: content indent is marker + 1
      data.padding = markerIndent + marker.length + 1;
      this.advanceOffset(1, false);
    } else {
      data.padding = markerIndent + marker.length + spaces;
      this.advanceOffset(spaces, true);
    }
    void item;
    return 1;
  }

  startIndentedCode(container: Blk): number {
    // Indented code cannot interrupt a paragraph, including one continued lazily.
    const lazyParagraph = !this.allClosed && !this.blank && this.tip.type === "paragraph";
    if (this.indent >= 4 && container.type !== "paragraph" && !this.blank && !lazyParagraph) {
      this.advanceOffset(4, false);
      this.closeUnmatchedBlocks();
      this.addChild("code_block");
      return 2;
    }
    return 0;
  }

  incorporateLine(rawLine: string): void {
    let allMatched = true;
    let container: Blk = this.doc;
    const tipAtStart = this.tip;
    this.oldtip = this.tip;
    this.offset = 0;
    this.column = 0;
    this.blank = false;
    this.partiallyConsumedTab = false;
    this.line = rawLine;

    let lastChild = container.children[container.children.length - 1];
    while (lastChild && lastChild.open) {
      container = lastChild;
      this.findNextNonspace();
      const res = this.continueBlock(container);
      if (res === 1) { allMatched = false; break; }
      if (res === 2) return;
      lastChild = container.children[container.children.length - 1];
    }
    if (!allMatched) container = container.parent!;

    this.allClosed = container === this.oldtip;
    this.lastMatchedContainer = container;

    let matchedLeaf = container.type !== "paragraph" && ACCEPTS_LINES.has(container.type);
    while (!matchedLeaf) {
      this.findNextNonspace();
      let res = this.startBlockquote();
      if (res === 0) res = this.startAtx();
      if (res === 0) res = this.startFence();
      if (res === 0) res = this.startHtmlBlock(container);
      if (res === 0) res = this.startSetext(container);
      if (res === 0) res = this.startThematic();
      if (res === 0) res = this.startFootnote(container);
      if (res === 0) res = this.startListItem(container);
      if (res === 0) res = this.startIndentedCode(container);
      if (res === 0) { this.advanceNextNonspace(); break; }
      container = this.tip;
      if (res === 2) matchedLeaf = true;
    }

    if (!this.allClosed && !this.blank && this.tip.type === "paragraph") {
      this.lastLineBlank = false;
      this.addLine();
    } else {
      this.closeUnmatchedBlocks();
      const t = container.type;
      const lastLineBlank = this.blank && !(
        t === "blockquote" ||
        (t === "code_block" && container.isFenced) ||
        (t === "item" && container.children.length === 0 && container.parent?.type === "list")
      );
      // Mark blankness on the matched chain and on blocks this line closes, so list
      // tightness sees blank lines that follow a block.
      for (let start: Blk | null = tipAtStart; start; start = start.parent) start.lastLineBlank = lastLineBlank;
      if (lastLineBlank) {
        // a blank line right after a closed block separates it from what follows
        let deep: Blk | null = tipAtStart;
        while (deep && (deep.type === "list" || deep.type === "item" || deep.type === "footnoteDef")) {
          deep = deep.children[deep.children.length - 1] ?? null;
        }
        if (deep && deep !== tipAtStart) deep.lastLineBlank = true;
      }
      for (let cont: Blk | null = container; cont; cont = cont.parent) cont.lastLineBlank = lastLineBlank;

      if (ACCEPTS_LINES.has(t)) {
        this.addLine();
        if (t === "html_block" && container.htmlBlockType! >= 1 && container.htmlBlockType! <= 5
          && RE_HTML_CLOSE[container.htmlBlockType!]!.test(this.line.slice(this.offset))) {
          this.finalize(container);
        }
      } else if (this.offset < this.line.length && !this.blank) {
        this.addChild("paragraph");
        this.advanceNextNonspace();
        this.addLine();
      }
    }
  }
}

function listsMatch(a: ListData, b: ListData): boolean {
  return a.type === b.type && a.delimiter === b.delimiter && a.bulletChar === b.bulletChar;
}

function endsWithBlankLine(b: Blk | null): boolean {
  while (b) {
    if (b.lastLineBlank) return true;
    if (b.type === "list" || b.type === "item") b = b.children[b.children.length - 1] ?? null;
    else b = null;
  }
  return false;
}

function finalizeList(list: Blk): void {
  let tight = true;
  const items = list.children;
  for (let i = 0; i < items.length && tight; i++) {
    const item = items[i]!;
    if (endsWithBlankLine(item) && i + 1 < items.length) { tight = false; break; }
    const subs = item.children;
    for (let j = 0; j < subs.length; j++) {
      if (endsWithBlankLine(subs[j]!) && (i + 1 < items.length || j + 1 < subs.length)) { tight = false; break; }
    }
  }
  list.tight = tight;
}

// ---------- block tree -> public nodes ----------

const RE_TASK = /^\[([ xX])\][ \t]+/;
const RE_CALLOUT = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*/i;

function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "\\" && s[i + 1] === "|") { cur += "|"; i++; continue; }
    if (c === "|") { cells.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  cells.push(cur.trim());
  return cells;
}

function parseTableLines(lines: string[], opts: Opts, refs: Map<string, LinkReference>): BlockNode | null {
  if (lines.length < 2) return null;
  const headerLine = lines[0]!;
  const delimLine = lines[1]!;
  if (!headerLine.includes("|") && !delimLine.includes("|")) return null;
  const delim = splitRow(delimLine);
  if (delim.length === 0 || !delim.every((c) => /^:?-+:?$/.test(c))) return null;
  const header = splitRow(headerLine);
  if (header.length !== delim.length) return null;
  const align = delim.map((c) => (c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : null)) as Array<"left" | "center" | "right" | null>;
  const rows: InlineNode[][][] = [];
  for (let i = 2; i < lines.length; i++) {
    const cells = splitRow(lines[i]!);
    const row: InlineNode[][] = [];
    for (let c = 0; c < header.length; c++) row.push(parseInlines(cells[c] ?? "", opts, refs));
    rows.push(row);
  }
  return {
    type: "table",
    header: header.map((c) => parseInlines(c, opts, refs)),
    rows,
    align,
  };
}

function convertBlock(b: Blk, opts: Opts, refs: Map<string, LinkReference>): BlockNode | null {
  switch (b.type) {
    case "paragraph": {
      const content = parseRefDefs(b.stringContent, refs);
      if (content.trim() === "") return null;
      if (opts.gfm) {
        const lines = content.replace(/\n$/, "").split("\n");
        const table = parseTableLines(lines, opts, refs);
        if (table) return table;
      }
      return { type: "paragraph", children: parseInlines(content.trim(), opts, refs) };
    }
    case "heading":
      return { type: "heading", level: b.level ?? 1, children: parseInlines(b.stringContent.trim(), opts, refs) };
    case "thematic_break":
      return { type: "thematicBreak" };
    case "code_block": {
      let value: string;
      let language = "";
      if (b.isFenced) {
        const content = b.stringContent;
        const nl = content.indexOf("\n");
        const first = nl === -1 ? content : content.slice(0, nl);
        const rest = nl === -1 ? "" : content.slice(nl + 1);
        const info = unescapeString(first.trim());
        language = info.split(/\s+/)[0] ?? "";
        value = rest;
      } else {
        value = b.stringContent.replace(/(\n *)+$/, "\n");
      }
      return { type: "codeBlock", language, value, fenced: !!b.isFenced };
    }
    case "html_block":
      // keep exactly one trailing newline, as CommonMark HTML blocks do
      return { type: "htmlBlock", value: b.stringContent.replace(/\n *$/, "\n").replace(/\n+$/, "\n") };
    case "blockquote": {
      let children = convertChildren(b, opts, refs);
      if (opts.callouts && b.children.length > 0 && b.children[0]!.type === "paragraph") {
        const m = b.children[0]!.stringContent.trimStart().match(RE_CALLOUT);
        if (m) {
          b.children[0]!.stringContent = b.children[0]!.stringContent.trimStart().slice(m[0].length);
          children = convertChildren(b, opts, refs);
          return { type: "callout", kind: m[1]!.toLowerCase(), children };
        }
      }
      return { type: "blockquote", children };
    }
    case "list": {
      const data = b.listData!;
      return {
        type: "list",
        ordered: data.type === "ordered",
        start: data.start,
        tight: b.tight !== false,
        children: convertChildren(b, opts, refs) as Extract<BlockNode, { type: "listItem" }>[],
      };
    }
    case "item": {
      let checked: boolean | null = null;
      const first = b.children[0];
      if (opts.gfm && first && first.type === "paragraph") {
        const trimmed = first.stringContent.trimStart();
        const m = trimmed.match(RE_TASK);
        if (m) {
          checked = m[1]!.toLowerCase() === "x";
          first.stringContent = trimmed.slice(m[0].length);
        }
      }
      return { type: "listItem", children: convertChildren(b, opts, refs), checked };
    }
    case "footnoteDef":
      return { type: "footnoteDef", id: b.id ?? "", children: convertChildren(b, opts, refs) };
    default:
      return null;
  }
}

function convertChildren(b: Blk, opts: Opts, refs: Map<string, LinkReference>): BlockNode[] {
  const out: BlockNode[] = [];
  for (const c of b.children) {
    const n = convertBlock(c, opts, refs);
    if (n) out.push(n);
  }
  return out;
}

function collectRefs(b: Blk, refs: Map<string, LinkReference>): void {
  if (b.type === "paragraph") parseRefDefs(b.stringContent, refs);
  for (const c of b.children) collectRefs(c, refs);
}

export function parseBlocks(src: string, opts: ParseOptions = {}): TextDocument {
  const o: Opts = { ...DEFAULT_OPTS, ...opts };
  const refs = new Map<string, LinkReference>();
  const p = new BlockParser(o, refs);
  const lines = src.replace(/\r\n?/g, "\n").replace(/\0/g, "\uFFFD").split("\n");
  for (const line of lines) p.incorporateLine(line);
  p.finish();
  // Link reference definitions may follow their uses: collect them all first.
  collectRefs(p.doc, refs);
  return { type: "document", children: convertChildren(p.doc, o, refs) };
}

export function parseMarkdown(src: string, opts: ParseOptions = {}): TextDocument {
  return parseBlocks(src, opts);
}
