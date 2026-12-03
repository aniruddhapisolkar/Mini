// MiniText — Markdown parser (CommonMark core + GFM + Mini extensions)
// Phase 2 implementation. Not yet full spec compliance; see tests for covered constructs.

import type { BlockNode, InlineNode, LinkReference, TextDocument } from "./types.js";
import { HTML5_ENTITIES } from "./entities.js";

export interface ParseOptions {
  gfm?: boolean;
  footnotes?: boolean;
  callouts?: boolean;
  extensions?: boolean;
}

const DEFAULT_OPTS: Required<ParseOptions> = {
  gfm: true,
  footnotes: true,
  callouts: true,
  extensions: true,
};

// ---------- utilities ----------

function normalizeNewlines(src: string): string {
  return src.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

function expandTabs(line: string): string {
  let result = "";
  let col = 0;
  for (const ch of line) {
    if (ch === "\t") {
      const spaces = 4 - (col % 4);
      result += " ".repeat(spaces);
      col += spaces;
    } else {
      result += ch;
      col++;
    }
  }
  return result;
}

function splitLines(src: string): string[] {
  const lines = normalizeNewlines(src).split("\n");
  // expand tabs to 4-space tab stops (CommonMark)
  return lines.map(expandTabs);
}

function isBlank(line: string): boolean {
  return /^\s*$/.test(line);
}

function isThematicBreak(line: string): boolean {
  // up to 3 spaces of indentation; the rest must be 3+ of one marker char
  // with only spaces/tabs between (tabs were expanded at line level)
  const t = line.replace(/^[ \t]{0,3}/, "");
  if (!/^[-*_]/.test(t)) return false;
  const chars = t.replace(/[ \t]/g, "");
  if (!/^(.)\1{2,}$/.test(chars)) return false;
  return chars.length >= 3;
}

function countIndent(line: string): number {
  let n = 0;
  for (const ch of line) {
    if (ch === " ") n++;
    else if (ch === "\t") n += 4;
    else break;
  }
  return n;
}

// ---------- inline parsing ----------

// Decode common HTML entities
const ENTITY_MAP: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00A0",
  copy: "©", reg: "®", trade: "™", hellip: "…", mdash: "—", ndash: "–",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
};

function decodeEntity(s: string): string {
  if (s.startsWith("&#")) {
    const hex = s.startsWith("&#x") || s.startsWith("&#X");
    const num = hex ? parseInt(s.slice(3), 16) : parseInt(s.slice(2), 10);
    if (isNaN(num)) return s;
    // Per spec: 0 becomes U+FFFD; code points beyond the Unicode range are
    // not character references at all (left literal)
    if (num === 0 || (num >= 0xD800 && num <= 0xDFFF)) return "\uFFFD";
    if (num > 0x10FFFF) return s;
    try { return String.fromCodePoint(num); } catch { return s; }
  }
  const name = s.slice(1, -1);
  if (Object.prototype.hasOwnProperty.call(HTML5_ENTITIES, name)) return HTML5_ENTITIES[name]!;
  if (Object.prototype.hasOwnProperty.call(ENTITY_MAP, name)) return ENTITY_MAP[name]!;
  return s;
}

// Inline parser: returns list of InlineNode
export function parseInlines(text: string, opts: Required<ParseOptions> = DEFAULT_OPTS, refs: Map<string, LinkReference> = new Map(), insideLink = false): InlineNode[] {
  const out: Array<InlineNode | DelimRun> = [];
  let i = 0;
  const n = text.length;
  let buf = "";

  const flushBuf = () => {
    if (buf.length > 0) {
      // entities are decoded at scan time; buf holds literals and escaped chars only
      out.push({ type: "text", value: buf });
      buf = "";
    }
  };

  // helper to parse emphasis recursively on a substring
  // We handle emphasis via delimiter runs below.

  while (i < n) {
    const ch = text[i];

    // backslash escape
    if (ch === "\\" && i + 1 < n) {
      const next = text[i + 1];
      if (/[!\"#$%&'()*+,\-./:;<=>?@\[\\\]^_`{|}~]/.test(next!)) {
        buf += next!;
        i += 2;
        continue;
      }
    }

    // code span
    if (ch === "`") {
      let j = i;
      while (j < n && text[j] === "`") j++;
      const ticks = j - i;
      // find a closing backtick string of exactly `ticks` length
      let k = -1;
      let p = j;
      while (p < n) {
        if (text[p] === "`") {
          let q = p;
          while (q < n && text[q] === "`") q++;
          if (q - p === ticks) { k = p; break; }
          p = q;
        } else {
          p++;
        }
      }
      if (k !== -1) {
        flushBuf();
        let code = text.slice(j, k).replace(/\n/g, " ");
        if (code.length >= 2 && code.startsWith(" ") && code.endsWith(" ") && /\S/.test(code)) {
          code = code.slice(1, -1);
        }
        out.push({ type: "code", value: code });
        i = k + ticks;
        continue;
      }
      // no close: treat the run as literal text
      buf += "`".repeat(ticks);
      i = j;
      continue;
    }

    // autolink <...>
    if (ch === "<") {
      // email or url
      const m = text.slice(i).match(/^<([a-zA-Z][a-zA-Z0-9+.\-]{1,31}:[^\u0000-\u0020\u007f<>]*)>/);
      if (m) {
        flushBuf();
        out.push({ type: "autolink", href: m[1]!, isEmail: false });
        i += m[0]!.length;
        continue;
      }
      const m2 = text.slice(i).match(/^<([a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*)>/);
      if (m2) {
        flushBuf();
        out.push({ type: "autolink", href: "mailto:" + m2[1], isEmail: true });
        // store display? we'll render href; display text separately? autolink node has no text; renderer uses href without mailto? We'll handle in render: show email
        // store original in href? Use a marker: keep href as mailto but renderer displays email. We'll adjust: store display in a field? Let's store href as the email for display and mark isEmail.
        // Actually set href to email for display purposes? Links need href. We'll render autolink: if isEmail show text=email, href=mailto:email. Need email value. Derive from href by stripping mailto:.
        i += m2[0].length;
        continue;
      }
      // raw HTML: comment, processing instruction, declaration, CDATA, open/close tag
      const htmlEnds = [scanHtmlComment(text, i), scanHtmlPI(text, i), scanHtmlDecl(text, i), scanHtmlCDATA(text, i), scanHtmlTag(text, i)];
      const htmlEnd = Math.max(...htmlEnds);
      if (htmlEnd !== -1) {
        flushBuf();
        out.push({ type: "rawHtml", value: text.slice(i, htmlEnd) });
        i = htmlEnd;
        continue;
      }
    }

    // image ![alt](url "title") or reference
    if (ch === "!" && text[i + 1] === "[") {
      const res = parseLinkOrImage(text, i + 1, true, opts, refs);
      if (res) {
        flushBuf();
        out.push(res.node as InlineNode);
        i = res.end;
        continue;
      }
    }

    // link [text](url) or reference
    if (ch === "[") {
      // footnote ref [^id]
      if (opts.footnotes && text[i + 1] === "^") {
        const m = text.slice(i).match(/^\[\^([^\]\s]+)\]/);
        if (m) {
          flushBuf();
          out.push({ type: "footnoteRef", id: m[1]! });
          i += m[0]!.length;
          continue;
        }
      }
      const res = parseLinkOrImage(text, i, false, opts, refs);
      if (res) {
        flushBuf();
        out.push(res.node as InlineNode);
        i = res.end;
        continue;
      }
    }

    // emphasis / strong / strikethrough / extensions
    // strikethrough ~~
    if (opts.gfm && ch === "~" && text[i + 1] === "~") {
      const res = parseDelimited(text, i, "~~", (inner) => ({ type: "strikethrough", children: parseInlines(inner, opts, refs, insideLink) }));
      if (res) { flushBuf(); out.push(res.node); i = res.end; continue; }
    }
    // highlight == (extension)
    if (opts.extensions && ch === "=" && text[i + 1] === "=") {
      const res = parseDelimited(text, i, "==", (inner) => ({ type: "highlight", children: parseInlines(inner, opts, refs, insideLink) }));
      if (res) { flushBuf(); out.push(res.node); i = res.end; continue; }
    }
    // superscript ^ (extension)
    if (opts.extensions && ch === "^") {
      const res = parseDelimited(text, i, "^", (inner) => ({ type: "superscript", children: parseInlines(inner, opts, refs, insideLink) }), true);
      if (res) { flushBuf(); out.push(res.node); i = res.end; continue; }
    }
    // subscript ~ (extension) — single ~ not ~~
    if (opts.extensions && ch === "~" && text[i + 1] !== "~") {
      const res = parseDelimited(text, i, "~", (inner) => ({ type: "subscript", children: parseInlines(inner, opts, refs, insideLink) }), true);
      if (res) { flushBuf(); out.push(res.node); i = res.end; continue; }
    }

    // emphasis / strong: collect delimiter runs; matched after the scan
    if (ch === "*" || ch === "_") {
      let runLen = 0;
      while (i + runLen < n && text[i + runLen] === ch) runLen++;
      const prev = i > 0 ? text[i - 1]! : "";
      const next = i + runLen < n ? text[i + runLen]! : "";
      const leftFlanking = !isWsChar(next) && (!isPunctChar(next) || isWsChar(prev) || isPunctChar(prev));
      const rightFlanking = !isWsChar(prev) && (!isPunctChar(prev) || isWsChar(next) || isPunctChar(next));
      let canOpen = leftFlanking && (ch === "*" || !rightFlanking || isPunctChar(prev));
      let canClose = rightFlanking && (ch === "*" || !leftFlanking || isPunctChar(next));
      if (canOpen || canClose) {
        flushBuf();
        out.push({ __delim: true, ch, count: runLen, canOpen, canClose });
        i += runLen;
        continue;
      }
      buf += ch.repeat(runLen);
      i += runLen;
      continue;
    }

    // hard line break: two trailing spaces or backslash at end
    if (ch === "\\" && i + 1 < n && text[i + 1] === "\n") {
      flushBuf();
      out.push({ type: "hardbreak" });
      i += 2;
      // consume the newline
      if (i < n && text[i] === "\n") i++;
      continue;
    }

    // GFM bare autolink (URL)
    if (opts.gfm && !insideLink && (i === 0 || !/[a-zA-Z0-9._%+-]/.test(text[i - 1]!))) {
      const autoUrl = ch === "h" ? text.slice(i).match(/^(https?:\/\/[^\s<]+[^\s<.,:;!?)])(?=[\s)]|$)/) : null;
      if (autoUrl && autoUrl[1]) {
        flushBuf();
        out.push({ type: "autolink", href: autoUrl[1], isEmail: false });
        i += autoUrl[1].length;
        continue;
      }
      const autoEmail = ch && /[a-zA-Z0-9._%+-]/.test(ch) ? text.slice(i).match(/^([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/) : null;
      if (autoEmail && autoEmail[1]) {
        flushBuf();
        out.push({ type: "autolink", href: "mailto:" + autoEmail[1], isEmail: true });
        i += autoEmail[1].length;
        continue;
      }
    }

    // entity reference
    if (ch === "&") {
      const m = text.slice(i).match(/^&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/);
      if (m) {
        flushBuf();
        out.push({ type: "text", value: decodeEntity(m[0]!) });
        i += m[0]!.length;
        continue;
      }
    }

    // newline handling (softbreak)
    if (ch === "\n") {
      // collapse: if previous ended with 2 spaces -> hardbreak already handled above? We handle two-space hardbreak separately.
      // Check two spaces before newline
      if (buf.endsWith("  ") || buf.endsWith("\t")) {
        buf = buf.replace(/\s+$/, "");
        flushBuf();
        out.push({ type: "hardbreak" });
      } else {
        flushBuf();
        out.push({ type: "softbreak" });
      }
      i++;
      continue;
    }

    buf += ch;
    i++;
  }

  // trailing whitespace at the very end of the content is insignificant
  buf = buf.replace(/[ \t]+$/, "");
  flushBuf();
  // match emphasis delimiter runs (CommonMark algorithm)
  const nodes = processEmphasisTokens(out as Array<InlineNode | DelimRun>);
  // merge adjacent text nodes
  return mergeText(nodes);
}

// A run of * or _ collected during the scan, matched by processEmphasisTokens.
interface DelimRun {
  __delim: true;
  ch: string;
  count: number;
  canOpen: boolean;
  canClose: boolean;
}

const isWsChar = (c: string) => c === "" || /\s/.test(c);
const isPunctChar = (c: string) => /[\p{P}\p{S}]/u.test(c);

function isDelimRun(t: InlineNode | DelimRun): t is DelimRun {
  return (t as DelimRun).__delim === true;
}

function toInline(t: InlineNode | DelimRun): InlineNode {
  return isDelimRun(t) ? { type: "text", value: t.ch.repeat(t.count) } : t;
}

// CommonMark emphasis matching (delimiter stack, per the spec's algorithm)
function processEmphasisTokens(tokens: Array<InlineNode | DelimRun>): InlineNode[] {
  const openersBottom = new Map<string, number>();
  let i = 0;
  while (i < tokens.length) {
    const closer = tokens[i]!;
    if (!isDelimRun(closer) || !closer.canClose) { i++; continue; }
    // find nearest compatible opener at or after the bottom for this closer
    const key = closer.ch + ":" + (closer.count % 3) + ":" + (closer.canOpen ? 1 : 0);
    const bottom = openersBottom.get(key) ?? 0;
    let openerIdx = -1;
    for (let j = i - 1; j >= bottom; j--) {
      const opener = tokens[j]!;
      if (!isDelimRun(opener) || opener.ch !== closer.ch || !opener.canOpen) continue;
      // multiple-of-3 rule
      const incompatible = (opener.canClose || closer.canOpen) && (opener.count + closer.count) % 3 === 0 &&
        !(opener.count % 3 === 0 && closer.count % 3 === 0);
      if (!incompatible) { openerIdx = j; break; }
    }
    if (openerIdx === -1) {
      openersBottom.set(key, Math.max(0, i - 1));
      if (!closer.canOpen) {
        // cannot open either: literal text
        tokens.splice(i, 1, { type: "text", value: closer.ch.repeat(closer.count) });
      }
      i++;
      continue;
    }
    const opener = tokens[openerIdx] as DelimRun;
    const inner = tokens.splice(openerIdx + 1, i - openerIdx - 1).map(toInline);
    // Splicing changes token indexes, invalidating cached search boundaries.
    openersBottom.clear();
    const take = Math.min(2, opener.count, closer.count);
    const node: InlineNode = take === 2
      ? { type: "strong", children: inner }
      : { type: "emphasis", children: inner };
    tokens.splice(openerIdx + 1, 0, node);
    opener.count -= take;
    closer.count -= take;
    if (closer.count === 0) {
      const ci = tokens.indexOf(closer);
      tokens.splice(ci, 1);
      i = openerIdx + 1;
    } else {
      i = openerIdx + 2;
    }
    if (opener.count === 0) {
      const oi = tokens.indexOf(opener);
      tokens.splice(oi, 1);
      i = oi;
    }
  }
  // unmatched delimiter runs become literal text
  return tokens.map(toInline);
}

// ---------- raw HTML scanners (CommonMark 6.10 grammar) ----------
// Each returns the index just past the construct, or -1 if not present/invalid.

const isHtmlWs = (c: string) => c === " " || c === "\t" || c === "\n";

function scanHtmlTag(text: string, i: number): number {
  const n = text.length;
  let j = i;
  if (text[j] !== "<") return -1;
  j++;
  const closing = text[j] === "/";
  if (closing) j++;
  if (j >= n || !/[a-zA-Z]/.test(text[j]!)) return -1;
  // tag name
  j++;
  while (j < n && /[a-zA-Z0-9-]/.test(text[j]!)) j++;
  if (closing) {
    while (j < n && isHtmlWs(text[j]!)) j++;
    if (text[j] !== ">") return -1;
    return j + 1;
  }
  // open tag: (ws+ attribute)* ws* (/> | >)
  while (true) {
    const wsStart = j;
    while (j < n && isHtmlWs(text[j]!)) j++;
    if (j >= n) return -1;
    if (text[j] === ">") return j + 1;
    if (text[j] === "/" && text[j + 1] === ">") return j + 2;
    if (j === wsStart) return -1; // whitespace required before each attribute
    // attribute name: [a-zA-Z_:][a-zA-Z0-9_.:-]*
    if (!/[a-zA-Z_:]/.test(text[j]!)) return -1;
    j++;
    while (j < n && /[a-zA-Z0-9_.:-]/.test(text[j]!)) j++;
    // optional = value
    let m = j;
    while (m < n && isHtmlWs(text[m]!)) m++;
    if (text[m] === "=") {
      m++;
      while (m < n && isHtmlWs(text[m]!)) m++;
      if (m >= n) return -1;
      const q = text[m]!;
      if (q === '"') {
        const end = text.indexOf('"', m + 1);
        if (end === -1) return -1;
        m = end + 1;
      } else if (q === "'") {
        const end = text.indexOf("'", m + 1);
        if (end === -1) return -1;
        m = end + 1;
      } else {
        // unquoted value: no whitespace, ", ', =, <, >, `
        while (m < n && !isHtmlWs(text[m]!) && !/["'=<>`]/.test(text[m]!)) m++;
      }
      j = m;
    }
  }
}

function scanHtmlComment(text: string, i: number): number {
  if (!text.startsWith("<!--", i)) return -1;
  const end = text.indexOf("-->", i + 2);
  return end === -1 ? -1 : end + 3;
}

function scanHtmlPI(text: string, i: number): number {
  if (!text.startsWith("<?", i)) return -1;
  const end = text.indexOf("?>", i + 2);
  return end === -1 ? -1 : end + 2;
}

function scanHtmlDecl(text: string, i: number): number {
  if (!/^<![A-Za-z]/.test(text.slice(i, i + 3))) return -1;
  const end = text.indexOf(">", i + 2);
  return end === -1 ? -1 : end + 1;
}

function scanHtmlCDATA(text: string, i: number): number {
  if (!text.startsWith("<![CDATA[", i)) return -1;
  const end = text.indexOf("]]>", i + 9);
  return end === -1 ? -1 : end + 3;
}

function mergeText(nodes: InlineNode[]): InlineNode[] {  const out: InlineNode[] = [];
  for (const n of nodes) {
    const last = out[out.length - 1];
    if (n.type === "text" && last && last.type === "text") {
      last.value += n.value;
    } else {
      out.push(n);
    }
  }
  return out;
}

function decodeEntities(s: string): string {
  return s.replace(/&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (m) => decodeEntity(m));
}

// parse delimited inline: delim string, returns node if closing found on same "scope"
function parseDelimited(
  text: string,
  start: number,
  delim: string,
  build: (inner: string) => InlineNode,
  singleCharNoNest = false
): { node: InlineNode; end: number } | null {
  const n = text.length;
  // opening delim at start
  if (!text.startsWith(delim, start)) return null;
  // find closing
  let i = start + delim.length;
  // skip if space after opening
  if (i < n && /\s/.test(text[i]!)) return null;
  // search
  let depth = 0;
  while (i < n) {
    if (text.startsWith(delim, i)) {
      // ensure not preceded by space
      if (i > start + delim.length && /\s/.test(text[i - 1]!)) {
        i++;
        continue;
      }
      // right-flanking check for closing
      const ch = delim[0];
      const afterClose = i + delim.length < n ? text[i + delim.length]! : "";
      const isWs = (c: string) => c === "" || /\s/.test(c);
      const isPunct = (c: string) => c !== "" && !/\s/.test(c) && !/[A-Za-z0-9]/.test(c);
      const rightFlanking = !isWs(text[i - 1]!) && (isPunct(text[i - 1]!) === false || isWs(afterClose) || isPunct(afterClose));
      const canClose = ch === "*"
        ? rightFlanking
        : rightFlanking && (afterClose === "" || isWs(afterClose) || isPunct(afterClose));
      if (!canClose) {
        i++;
        continue;
      }
      const inner = text.slice(start + delim.length, i);
      if (inner.length === 0) return null;
      // no newlines inside for single-line delimiters? allow
      return { node: build(inner), end: i + delim.length };
    }
    // skip escaped
    if (text[i] === "\\") { i += 2; continue; }
    i++;
  }
  return null;
}

function parseLinkOrImage(
  text: string,
  start: number,
  isImage: boolean,
  opts: Required<ParseOptions>,
  refs: Map<string, LinkReference>
): { node: InlineNode; end: number } | null {
  // start at '[' (or already past ! for image? We pass index of '[')
  // parse bracketed text
  const bracket = matchBalanced(text, start, "[", "]");
  if (!bracket) return null;
  const label = text.slice(start + 1, bracket.close);
  const after = bracket.close + 1;
  const n = text.length;

  // inline link/image (...)
  if (after < n && text[after] === "(") {
    const paren = matchBalancedParen(text, after);
    if (!paren) return null;
    const content = text.slice(after + 1, paren.close).trim();
    // split url and title
    const dest = parseLinkDestination(content);
    if (!dest) return null;
    const { url, title } = dest;
    const children = parseInlines(label, opts, refs, !isImage);
    if (!isImage && containsLink(children)) return null;
    const alt = isImage ? inlineToText(children) : "";
    const node: InlineNode = isImage
      ? (title !== undefined ? { type: "image", src: url, alt, title } : { type: "image", src: url, alt })
      : (title !== undefined ? { type: "link", href: url, title, children } : { type: "link", href: url, children });
    return { node, end: paren.close + 1 };
  }

  // reference link [label][ref] or [label]
  // check for [ref]
  let refLabel = label;
  let idx = after;
  if (idx < n && text[idx] === "[") {
    const r2 = matchBalanced(text, idx, "[", "]");
    if (!r2) return null;
    refLabel = text.slice(idx + 1, r2.close) || label;
    idx = r2.close + 1;
  } else {
    // shortcut reference: only if no ( follows; idx stays after first bracket
    idx = after;
  }
  // lookup ref
  const key = refLabel.trim().toLowerCase().replace(/\s+/g, " ");
  const ref = refs.get(key);
  if (!ref) {
    // could be a link ref definition not yet... try case-insensitive search already in map
    return null;
  }
  const children = parseInlines(label, opts, refs, !isImage);
  if (!isImage && containsLink(children)) return null;
  const alt = isImage ? inlineToText(children) : "";
  const node: InlineNode = isImage
    ? (ref.title !== undefined ? { type: "image", src: ref.url, alt, title: ref.title } : { type: "image", src: ref.url, alt })
    : (ref.title !== undefined ? { type: "link", href: ref.url, title: ref.title, children } : { type: "link", href: ref.url, children });
  return { node, end: idx };
}

function containsLink(nodes: InlineNode[]): boolean {
  return nodes.some(node => node.type === "link" || node.type === "autolink" ||
    ("children" in node && containsLink(node.children)));
}

function matchBalanced(text: string, start: number, open: string, close: string): { close: number } | null {
  if (text[start] !== open) return null;
  let depth = 0;
  let i = start;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\") { i += 2; continue; }
    if (ch === "`") {
      let runEnd = i + 1;
      while (text[runEnd] === "`") runEnd++;
      const length = runEnd - i;
      let j = runEnd;
      while ((j = text.indexOf("`", j)) !== -1) {
        let end = j + 1;
        while (text[end] === "`") end++;
        if (end - j === length) { i = end; break; }
        j = end;
      }
      if (j !== -1) continue;
      i = runEnd; continue;
    }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) return { close: i };
    }
    // skip code spans? simplified
    i++;
  }
  return null;
}

function matchBalancedParen(text: string, start: number): { close: number } | null {
  if (text[start] !== "(") return null;
  let depth = 0;
  let i = start;
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\") { i += 2; continue; }
    if (ch === "(") depth++;
    else if (ch === ")") {
      depth--;
      if (depth === 0) return { close: i };
    }
    i++;
  }
  return null;
}

function parseLinkDestination(content: string): { url: string; title?: string } | null {
  content = content.trim();
  let url = content;
  let title: string | undefined;
  // handle angle-bracketed url
  if (content.startsWith("<")) {
    let end = 1;
    while (end < content.length && content[end] !== ">") {
      if (content[end] === "\\" && /[<>\\]/.test(content[end + 1] ?? "")) { end += 2; continue; }
      if (content[end] === "<" || content[end] === "\n") return null;
      end++;
    }
    if (end >= content.length) return null;
    url = unescapeAndDecode(content.slice(1, end));
    const suffix = content.slice(end + 1);
    if (suffix && !/^\s/.test(suffix)) return null;
    const rest = suffix.trim();
    if (rest) {
      const t = extractTitle(rest);
      if (t === null) return null;
      title = t;
    }
    return title !== undefined ? { url, title } : { url };
  }
  // split by whitespace for title
  const m = content.match(/^(\S+)(?:\s+([\s\S]+))?$/);
  if (!m && content) return null;
  if (m) {
    url = unescapeAndDecode(m[1]!);
    if (m[2]) {
      const t = extractTitle(m[2]!.trim());
      if (t === null) return null;
      title = t;
    }
  }
  return title !== undefined ? { url, title } : { url };
}

// title must begin with a literal quote/paren and end with the matching char
function extractTitle(rest: string): string | null {
  const first = rest[0]!;
  if ((first === '"' || first === "'" || first === "(") && rest.length >= 2) {
    const last = rest[rest.length - 1]!;
    const closing = first === "(" ? ")" : first;
    if (last !== closing) return null;
    for (let i = 1; i < rest.length - 1; i++) {
      if (rest[i] === "\\" && /[!-/:-@[-`{-~]/.test(rest[i + 1]!)) { i++; continue; }
      if (rest[i] === closing || (first === "(" && rest[i] === "(")) return null;
    }
    return unescapeAndDecode(rest.slice(1, -1));
  }
  return null;
}

// single left-to-right pass: backslash escapes and entity references
function unescapeAndDecode(s: string): string {
  let out = "";
  let i = 0;
  while (i < s.length) {
    const c = s[i]!;
    if (c === "\\" && i + 1 < s.length && /[!-/:-@[-`{-~]/.test(s[i + 1]!)) {
      out += s[i + 1]!;
      i += 2;
      continue;
    }
    if (c === "&") {
      const m = s.slice(i).match(/^&(?:#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/);
      if (m) { out += decodeEntity(m[0]!); i += m[0]!.length; continue; }
    }
    out += c;
    i++;
  }
  return out;
}

function stripQuotes(s: string): string {
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  if (s.startsWith("(") && s.endsWith(")")) return s.slice(1, -1);
  return s;
}

// ---------- block parsing ----------

export function parseBlocks(src: string, opts: ParseOptions = {}): TextDocument {
  const o = { ...DEFAULT_OPTS, ...opts };
  const lines = splitLines(src);
  const refs = new Map<string, LinkReference>();
  // Collect reference definitions only while parsing real block boundaries
  // (not from code fences or inside paragraphs). A second pass resolves
  // forward references after all definitions, including nested ones, exist.
  let children = parseBlockList(lines, o, refs, 0, lines.length);
  if (refs.size) children = parseBlockList(lines, o, refs, 0, lines.length);
  return { type: "document", children };
}

function parseReferenceDefinition(lines: string[], start: number, end: number): { ref: LinkReference; next: number } | null {
  const first = lines[start]!;
  if (!/^ {0,3}\[/.test(first)) return null;
  let prefix = first.trimStart();
  let i = start;
  let match = prefix.match(/^\[((?:\\.|[^\[\]\\])+)\]:[ \t]*(.*)$/s);
  while (!match && i + 1 < end && prefix.length <= 1001 && !isBlank(lines[i + 1]!)) {
    // Labels may span lines, but cannot contain unescaped brackets.
    if (/(^|[^\\])\]/.test(prefix)) break;
    prefix += "\n" + lines[++i]!.trim();
    match = prefix.match(/^\[((?:\\.|[^\[\]\\])+)\]:[ \t]*(.*)$/s);
  }
  if (!match || !match[1]!.trim() || match[1]!.length > 999) return null;
  const label = match[1]!;
  let dest = match[2]!.trim();
  if (!dest) {
    if (++i >= end || isBlank(lines[i]!)) return null;
    dest = lines[i]!.trim();
  }
  const destination = /^<(?:\\.|[^<>\\])*?>|^\S+/.exec(dest)?.[0];
  if (!destination) return null;
  // If a title starts on the destination line it must parse successfully.
  // Optional titles on following lines consume them only if valid.
  const suffix = dest.slice(destination.length);
  const titleOnSameLine = suffix.trim() !== "";
  let full = dest;
  let next = i + 1;
  let title = suffix.trimStart();
  if (!titleOnSameLine && next < end && /^[ \t]*["'(]/.test(lines[next]!)) {
    title = lines[next++]!.trim();
    full += "\n" + title;
  }
  if (title) {
    const delimiter = title[0]!;
    if (/^["'(]$/.test(delimiter)) {
      const closing = delimiter === "(" ? ")" : delimiter;
      // Scan for a closing delimiter once per line, not once per growing
      // title: malformed definitions must not repeatedly reparse the rest of
      // a large paragraph.
      let offset = 1;
      while (true) {
        let closed = false;
        for (; offset < title.length; offset++) {
          if (title[offset] === "\\" && offset + 1 < title.length) { offset++; continue; }
          if (title[offset] === closing) { closed = true; break; }
        }
        if (closed || next >= end || isBlank(lines[next]!)) break;
        title = lines[next++]!.trim();
        full += "\n" + title;
        offset = 0;
      }
    }
  }
  let parsed = parseLinkDestination(full);
  if (!parsed && !titleOnSameLine) { parsed = parseLinkDestination(dest); next = i + 1; }
  if (!parsed) return null;
  return { ref: { label, ...parsed }, next };
}

function parseBlockList(lines: string[], opts: Required<ParseOptions>, refs: Map<string, LinkReference>, start: number, end: number): BlockNode[] {
  const blocks: BlockNode[] = [];
  let i = start;
  while (i < end) {
    if (isBlank(lines[i]!)) { i++; continue; }

    // thematic break
    if (isThematicBreak(lines[i]!)) {
      blocks.push({ type: "thematicBreak" });
      i++;
      continue;
    }

    // ATX heading
    const atx = lines[i]!.match(/^ {0,3}(#{1,6})(?:[ \t]+(.*)|[ \t]*$)/);
    if (atx) {
      const level = atx[1]!.length;
      let rest = atx[2] ?? "";
      if (/^[ \t]*#+[ \t]*$/.test(rest)) {
        // the entire content is a closing sequence
        rest = "";
      } else {
        rest = rest.trim().replace(/[ \t]+#+[ \t]*$/, "");
      }
      blocks.push({ type: "heading", level, children: parseInlines(rest, opts, refs) });
      i++;
      continue;
    }

    // fenced code block
    const fence = lines[i]!.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence && !(fence[1]![0] === "`" && fence[2]!.includes("`"))) {
      const marker = fence[1]!;
      const info = fence[2]!;
      const char = marker[0];
      const minLen = marker.length;
      const openIndent = countIndent(lines[i]!);
      const lang = unescapeAndDecode(info.trim().split(/[ \t]+/)[0] ?? "");
      i++;
      const codeLines: string[] = [];
      while (i < end) {
        const closeM = lines[i]!.match(char === "`" ? /^ {0,3}(`{3,})[ \t]*$/ : /^ {0,3}(~{3,})[ \t]*$/);
        if (closeM && closeM[1]![0] === char && closeM[1]!.length >= minLen) {
          i++;
          break;
        }
        codeLines.push(openIndent > 0 ? lines[i]!.replace(new RegExp(`^ {1,${openIndent}}`), "") : lines[i]!);
        i++;
        if (i >= end) break;
      }
      const fencedValue = codeLines.length > 0 ? codeLines.join("\n") + "\n" : ""; blocks.push({ type: "codeBlock", language: lang, value: fencedValue, fenced: true });
      continue;
    }

    // setext headings are handled inside paragraph collection below

    // blockquote
    if (/^ {0,3}>/.test(lines[i]!)) {
      // collect lines belonging to blockquote
      const bqLines: string[] = [];
      while (i < end && (/^ {0,3}>/.test(lines[i]!) || (bqLines.length > 0 && !isBlank(lines[i]!) && countIndent(lines[i]!) >= 0 && !isBlockStart(lines[i]!)))) {
        // simpler: collect consecutive > lines and continuation lines
        if (/^ {0,3}>/.test(lines[i]!)) {
          bqLines.push(lines[i]!.replace(/^ {0,3}> ?/, ""));
          i++;
        } else if (!isBlank(lines[i]!) && bqLines.length > 0 && !isBlockStart(lines[i]!) && bqLines[bqLines.length - 1]!.trim() !== "") {
          // lazy continuation
          bqLines.push(lines[i]!);
          i++;
        } else {
          break;
        }
      }
      const inner = parseBlockList(bqLines, opts, refs, 0, bqLines.length);
      // callout detection
      if (opts.callouts && inner.length > 0 && inner[0]!.type === "paragraph") {
        const firstText = inlineToText(inner[0]!.children);
        const cm = firstText.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i);
        if (cm) {
          const kind = cm[1]!.toLowerCase();
          // remove the marker from paragraph
          // rebuild paragraph children without marker
          const newChildren = stripCalloutMarker(inner[0]!.children);
          const rest = newChildren.length > 0 ? [{ ...inner[0]!, children: newChildren } as BlockNode] : [];
          const children = [...rest, ...inner.slice(1)];
          blocks.push({ type: "callout", kind, children });
          continue;
        }
      }
      blocks.push({ type: "blockquote", children: inner });
      continue;
    }

    // list
    const listMatch = lines[i]!.match(/^ {0,3}([-+*]|\d{1,9}[.)])(?:[ \t]|$)/);
    if (listMatch && !isThematicBreak(lines[i]!)) {
      const { items, newI } = parseList(lines, opts, refs, i, end);
      blocks.push(items);
      i = newI;
      continue;
    }

    // GFM table
    if (opts.gfm && i + 1 < end && isTableHeader(lines[i]!) && isTableDelimiter(lines[i + 1]!) &&
        splitTableRow(lines[i]!).length === splitTableRow(lines[i + 1]!).length) {
      const { table, newI } = parseTable(lines, opts, refs, i, end);
      blocks.push(table);
      i = newI;
      continue;
    }

    // html block (spec types 1-7)
    const hType = htmlBlockType(lines[i]!);
    if (hType) {
      const htmlLines: string[] = [];
      const tagName = hType === 1 ? (lines[i]!.match(/^ {0,3}<(script|pre|style|textarea)/i)![1]!.toLowerCase()) : "";
      const endRe = hType === 1 ? new RegExp(`</${tagName}`, "i")
        : hType === 2 ? /-->/
        : hType === 3 ? /\?>/
        : hType === 4 ? />/
        : hType === 5 ? /\]\]>/
        : null;
      while (i < end) {
        const l = lines[i]!;
        htmlLines.push(l);
        i++;
        if (hType <= 5) {
          if (endRe!.test(l)) break;
        } else {
          if (isBlank(l)) { htmlLines.pop(); i--; break; }
        }
      }
      blocks.push({ type: "htmlBlock", value: htmlLines.join("\n") });
      continue;
    }

    // indented code block (4 spaces) — only if not in paragraph context
    if (/^ {4}/.test(lines[i]!) && !isBlank(lines[i]!)) {
      const codeLines: string[] = [];
      while (i < end && (/^ {4}/.test(lines[i]!) || isBlank(lines[i]!))) {
        if (isBlank(lines[i]!)) { codeLines.push(""); i++; continue; }
        codeLines.push(lines[i]!.replace(/^ {4}/, ""));
        i++;
      }
      // trim trailing blanks
      while (codeLines.length > 0 && codeLines[codeLines.length - 1] === "") codeLines.pop();
      const indentedValue = codeLines.length > 0 ? codeLines.join("\n") + "\n" : ""; blocks.push({ type: "codeBlock", language: "", value: indentedValue, fenced: false });
      continue;
    }

    // footnote definition [^id]:
    if (opts.footnotes) {
      const fm = lines[i]!.match(/^\[\^([^\]]+)\]:\s*(.*)$/);
      if (fm) {
        const id = fm[1]!;
        const rest = fm[2] ?? "";
        const contentLines = [rest];
        i++;
        // collect indented continuation
        while (i < end && (countIndent(lines[i]!) >= 4 || (lines[i]!.trim() !== "" && countIndent(lines[i]!) >= 1 && !isBlockStart(lines[i]!)))) {
          if (isBlank(lines[i]!)) { contentLines.push(""); i++; continue; }
          contentLines.push(lines[i]!.replace(/^ {1,4}/, ""));
          i++;
        }
        const inner = parseBlockList(contentLines, opts, refs, 0, contentLines.length);
        blocks.push({ type: "footnoteDef", id, children: inner.length ? inner : [{ type: "paragraph", children: parseInlines(rest, opts, refs) }] });
        continue;
      }
    }

    // Link reference definitions are recognized only at a block boundary.
    const definition = parseReferenceDefinition(lines, i, end);
    if (definition) {
      const key = definition.ref.label.trim().toLowerCase().replace(/\s+/g, " ");
      if (!refs.has(key)) refs.set(key, definition.ref);
      i = definition.next;
      continue;
    }

    // paragraph (default); may end in a setext heading underline
    const paraLines: string[] = [];
    let setextLevel: number | null = null;
    while (i < end) {
      const line = lines[i]!;
      if (isBlank(line)) break;
      if (paraLines.length > 0) {
        // setext underline candidate (takes precedence over thematic break)
        const under = line.replace(/^ {0,3}/, "");
        if (/^=+[ \t]*$/.test(under)) { setextLevel = 1; i++; break; }
        if (/^-+[ \t]*$/.test(under)) { setextLevel = 2; i++; break; }
      }
      if (paraLines.length > 0 && interruptsParagraph(line)) break;
      // paragraph lines: leading whitespace stripped (spec: initial spaces removed)
      paraLines.push(line.replace(/^[ \t]+/, ""));
      i++;
    }
    if (setextLevel !== null) {
      blocks.push({ type: "heading", level: setextLevel, children: parseInlines(paraLines.join("\n"), opts, refs) });
    } else if (paraLines.length > 0) {
      blocks.push({ type: "paragraph", children: parseInlines(paraLines.join("\n"), opts, refs) });
    } else {
      i++;
    }
  }
  return blocks;
}

// blocks that may interrupt an open paragraph, with the spec's restrictions
function interruptsParagraph(line: string): boolean {
  if (!isBlockStart(line)) return false;
  // type 7 HTML blocks cannot interrupt a paragraph
  if (htmlBlockType(line) === 7) return false;
  // setext underlines can't interrupt (handled in paragraph loop); thematic break can
  const lm = line.match(/^ {0,3}([-+*]|\d{1,9}[.)])[ \t](.*)$/);
  if (lm) {
    const marker = lm[1]!;
    const content = (lm[2] ?? "").trim();
    // empty items cannot interrupt a paragraph; ordered items must start with 1
    if (content === "") return false;
    if (/\d/.test(marker) && parseInt(marker, 10) !== 1) return false;
  }
  return true;
}

// spec block-tag names for HTML block type 6
const HTML_BLOCK_TAGS = new Set([
  "address", "article", "aside", "base", "basefont", "blockquote", "body", "caption",
  "center", "col", "colgroup", "dd", "details", "dialog", "dir", "div", "dl", "dt",
  "fieldset", "figcaption", "figure", "footer", "form", "frame", "frameset",
  "h1", "h2", "h3", "h4", "h5", "h6", "head", "header", "hr", "html", "iframe",
  "legend", "li", "link", "main", "menu", "menuitem", "nav", "noframes", "ol",
  "optgroup", "option", "p", "param", "search", "section", "source", "summary",
  "table", "tbody", "td", "tfoot", "th", "thead", "title", "tr", "track", "ul",
]);

// returns HTML block type 1-7, or 0 if not an HTML block start
function htmlBlockType(line: string): number {
  if (/^ {0,3}<!\[CDATA\[/.test(line)) return 5;
  if (/^ {0,3}<!--/.test(line)) return 2;
  if (/^ {0,3}<\?/.test(line)) return 3;
  if (/^ {0,3}<![A-Z]/.test(line)) return 4;
  if (/^ {0,3}<(script|pre|style|textarea)(?:[ \t]|>|$)/i.test(line)) return 1;
  const m = line.match(/^ {0,3}<\/?([a-zA-Z][a-zA-Z0-9-]*)(?=[\s/>]|$)/);
  if (m && HTML_BLOCK_TAGS.has(m[1]!.toLowerCase())) return 6;
  // type 7: a complete open/close tag alone on the line (with optional trailing whitespace)
  const indent = /^ {0,3}/.exec(line)![0].length;
  const tagEnd = scanHtmlTag(line, indent);
  if (tagEnd !== -1 && line.slice(tagEnd).trim() === "") return 7;
  return 0;
}

function isBlockStart(line: string): boolean {
  if (isBlank(line)) return true;
  if (isThematicBreak(line)) return true;
  if (/^ {0,3}#{1,6}(?:[ \t]|$)/.test(line)) return true;
  if (/^ {0,3}(`{3,}|~{3,})/.test(line)) return true;
  if (/^ {0,3}>/.test(line)) return true;
  if (/^ {0,3}([-+*]|\d{1,9}[.)])\s/.test(line)) return true;
  if (htmlBlockType(line) > 0) return true;
  return false;
}

// ---------- list parsing ----------

// Parse a potential list marker line per the spec's rules 1–3.
function parseMarkerLine(line: string): {
  indent: number; marker: string; ordered: boolean; num: number; delim: string;
  contentIndent: number; firstContent: string; blankItem: boolean;
} | null {
  const m = line.match(/^([ \t]{0,3})([-+*]|\d{1,9}[.)])([ \t]*)(.*)$/);
  if (!m) return null;
  const indent = m[1]!.length;
  const marker = m[2]!;
  const ordered = /\d/.test(marker);
  const num = ordered ? parseInt(marker, 10) : 1;
  const delim = ordered ? marker[marker.length - 1]! : "";
  const spaces = m[3]!.length;
  const rest = m[4] ?? "";
  if (rest.trim() === "") {
    // rule 2: blank first line; content indent = indent + W + 1
    return { indent, marker, ordered, num, delim, contentIndent: indent + marker.length + 1, firstContent: "", blankItem: true };
  }
  if (spaces === 0) return null; // marker must be followed by whitespace
  if (spaces <= 4) {
    // rule 1: content indent = indent + W + N
    return { indent, marker, ordered, num, delim, contentIndent: indent + marker.length + spaces, firstContent: rest, blankItem: false };
  }
  // N > 4: rule 3 — one space counts; the rest begins with 4+ spaces (indented code)
  return { indent, marker, ordered, num, delim, contentIndent: indent + marker.length + 1, firstContent: " ".repeat(spaces - 1) + rest, blankItem: false };
}

function parseList(lines: string[], opts: Required<ParseOptions>, refs: Map<string, LinkReference>, start: number, end: number): { items: BlockNode; newI: number } {
  const first = parseMarkerLine(lines[start]!)!;
  const ordered = first.ordered;
  const bulletChar = first.marker;
  const delim = first.delim;
  const startNum = first.num;
  const itemRanges: Array<[number, number, boolean]> = [];
  let i = start + 1; // first marker line already consumed
  let C = first.contentIndent;
  let itemStart = start;
  let sawBlankInside = false; // any blank line inside the current item
  let curBlankItem = first.blankItem;
  let sawContent = false; // item has non-blank content
  let itemOpen = true;

  const endItem = (at: number) => {
    itemRanges.push([itemStart, at, sawBlankInside]);
    sawBlankInside = false;
    itemOpen = false;
  };

  while (i < end) {
    const line = lines[i]!;
    if (isBlank(line)) {
      if (curBlankItem && !sawContent) {
        // a blank-start item can be followed by at most one blank line
        endItem(i);
        i++;
        break;
      }
      // skip blanks; item continues only if content follows at indent >= C,
      // or a new same-type item starts
      let j = i;
      while (j < end && isBlank(lines[j]!)) j++;
      if (j >= end) { endItem(i); i = end; break; }
      const next = lines[j]!;
      const nm = parseMarkerLine(next);
      if (nm && nm.ordered === ordered && (ordered ? nm.delim === delim : nm.marker === bulletChar) && nm.indent < C) {
        sawBlankInside = true;
        endItem(j);
        itemStart = j; i = j + 1; C = nm.contentIndent; curBlankItem = nm.blankItem; sawContent = false; itemOpen = true;
        continue;
      }
      if (countIndent(next) >= C) {
        sawBlankInside = true;
        i = j;
        continue;
      }
      endItem(i);
      i = j;
      break;
    }
    const nm = parseMarkerLine(line);
    if (nm && nm.ordered === ordered && (ordered ? nm.delim === delim : nm.marker === bulletChar) && nm.indent < C) {
      // thematic break takes precedence over a new list item
      if (isThematicBreak(line)) { endItem(i); break; }
      endItem(i);
      itemStart = i; C = nm.contentIndent; curBlankItem = nm.blankItem; sawContent = false; itemOpen = true;
      i++;
      continue;
    }
    if (nm && nm.indent < C) {
      // different list type at lower indent: ends this list
      if (isThematicBreak(line)) { endItem(i); break; }
      endItem(i);
      break;
    }
    if (isThematicBreak(line)) { endItem(i); break; }
    if (countIndent(line) >= C) { sawContent = true; i++; continue; }
    // lazy continuation: only an open paragraph can be continued lazily
    const prev = lines[i - 1]!;
    if (!isBlank(prev) && !isBlockStart(prev.trim()) && !isBlockStart(line)) {
      sawContent = true;
      i++;
      continue;
    }
    endItem(i);
    break;
  }
  if (itemOpen) endItem(i);

  // parse each item
  const items: any[] = [];
  for (const [s, e, hadBlank] of itemRanges) {
    const mk = parseMarkerLine(lines[s]!)!;
    const itemLines: string[] = [mk.firstContent];
    let hasBlank = hadBlank;
    for (let j = s + 1; j < e; j++) {
      const l = lines[j]!;
      if (isBlank(l)) { itemLines.push(""); continue; }
      const ind = countIndent(l);
      itemLines.push(ind >= mk.contentIndent
        ? l.replace(new RegExp(`^ {1,${mk.contentIndent}}`), "")
        : l.replace(/^[ \t]+/, ""));
    }
    if (itemLines.some(l => l === "")) hasBlank = hasBlank || false; // mid-item blanks tracked during collection
    // trailing blank content lines do not count
    while (itemLines.length > 1 && itemLines[itemLines.length - 1] === "") itemLines.pop();
    // task list check
    let checked: boolean | null = null;
    const taskMatch = (itemLines[0] || "").match(/^\[([ xX])\]\s+(.*)$/);
    if (opts.gfm && taskMatch) {
      checked = taskMatch[1]!.toLowerCase() === "x";
      itemLines[0] = taskMatch[2]!;
    }
    const inner = parseBlockList(itemLines, opts, refs, 0, itemLines.length);
    items.push({ type: "listItem", children: inner.length ? inner : [{ type: "paragraph", children: parseInlines(itemLines.join("\n"), opts, refs) }], checked });
    if (hasBlank) (items[items.length - 1] as any).loose = true;
  }
  const tight = !items.some(it => (it as any).loose);
  const listNode: BlockNode = {
    type: "list",
    ordered,
    start: startNum,
    tight,
    children: items,
  } as any;
  return { items: listNode, newI: i };
}

// ---------- table parsing ----------

function isTableHeader(line: string): boolean {
  return line.includes("|");
}
function isTableDelimiter(line: string): boolean {
  const t = line.trim();
  if (!t.includes("|")) return false;
  const cells = splitTableRow(t);
  if (cells.length === 0) return false;
  return cells.every(c => /^:?-{3,}:?$/.test(c));
}

function splitTableRow(line: string): string[] {
  const s = line.trim();
  const cells: string[] = [];
  let cell = "";
  let trailingPipe = false;
  for (let i = s.startsWith("|") ? 1 : 0; i < s.length; i++) {
    const ch = s[i]!;
    trailingPipe = false;
    if (ch === "\\" && i + 1 < s.length) {
      const next = s[++i]!;
      cell += next === "|" ? next : ch + next;
    } else if (ch === "|") {
      cells.push(cell.trim());
      cell = "";
      trailingPipe = true;
    } else cell += ch;
  }
  if (!trailingPipe) cells.push(cell.trim());
  return cells;
}

function parseTable(lines: string[], opts: Required<ParseOptions>, refs: Map<string, LinkReference>, start: number, end: number): { table: BlockNode; newI: number } {
  const headerLine = lines[start]!;
  const delimLine = lines[start + 1]!;
  const align = splitTableRow(delimLine).map(c => {
    const left = c.startsWith(":");
    const right = c.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    if (left) return "left";
    return null;
  });

  const header = splitTableRow(headerLine).map(cell => parseInlines(cell, opts, refs));
  const rows: InlineNode[][][] = [];
  let i = start + 2;
  while (i < end && lines[i]!.trim() !== "" && lines[i]!.includes("|")) {
    const cells = splitTableRow(lines[i]!);
    rows.push(header.map((_, idx) => parseInlines(cells[idx] ?? "", opts, refs)));
    i++;
  }
  const table: BlockNode = { type: "table", header, rows, align };
  return { table, newI: i };
}

// ---------- helpers ----------

function inlineToText(nodes: InlineNode[]): string {
  let s = "";
  for (const n of nodes) {
    switch (n.type) {
      case "text": s += n.value; break;
      case "code": s += n.value; break;
      case "image": s += n.alt; break;
      case "autolink": s += n.isEmail ? n.href.replace(/^mailto:/, "") : n.href; break;
      case "softbreak": s += " "; break;
      case "hardbreak": s += " "; break;
      default: if ("children" in n && Array.isArray((n as any).children)) s += inlineToText((n as any).children); break;
    }
  }
  return s;
}

function stripCalloutMarker(nodes: InlineNode[]): InlineNode[] {
  // remove leading text node portion "[!NOTE]" etc.
  const out = [...nodes];
  if (out.length === 0) return out;
  const first = out[0]!;
  if (first.type === "text") {
    const m = first.value.match(/^\[![A-Z]+\]\s*/i);
    if (m) {
      const rest = first.value.slice(m[0]!.length);
      if (rest) out[0] = { type: "text", value: rest };
      else out.shift();
    }
  }
  return out;
}

export function parseMarkdown(src: string, opts: ParseOptions = {}): TextDocument {
  const o = { ...DEFAULT_OPTS, ...opts };
  return parseBlocks(src, o);
}
