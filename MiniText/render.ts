// MiniText — HTML renderer (sanitized)

import type { BlockNode, InlineNode, ListItemNode, TextDocument } from "./types.js";
import { sanitizeHtml, isSafeUrl, Typography, TextProcessor } from "../MiniRender/text/index.js";
const escapeHtml = TextProcessor.escapeHtml;

/** Highlights fenced code blocks; MiniCode registers one (see MiniCode/highlight). */
export type CodeHighlighter = (code: string, language: string) => string;
let codeHighlighter: CodeHighlighter | null = null;

/**
 * Register the highlighter used for fenced code blocks that carry a language.
 * MiniText stays independent of MiniCode until this is called, which keeps the
 * selective `mini/text` bundle free of the grammar table. The composition root
 * (index.ts) wires MiniCode in.
 */
export function registerCodeHighlighter(fn: CodeHighlighter | null): void {
  codeHighlighter = fn;
}

export interface RenderOptions {
  sanitize?: boolean;
  typography?: boolean;
  gfm?: boolean;
  /** Highlight fenced code blocks that carry a language. Default: true. */
  highlight?: boolean;
}

export function renderBlocks(blocks: BlockNode[], opts: RenderOptions = {}): string {
  const sanitize = opts.sanitize !== false;
  const typo = opts.typography === true;
  return blocks.map(b => renderBlock(b, opts, sanitize, typo)).join("\n");
}

export function renderDocument(doc: TextDocument, opts: RenderOptions = {}): string {
  return renderBlocks(doc.children, opts);
}

function renderBlock(b: BlockNode, opts: RenderOptions, sanitize: boolean, typo: boolean): string {
  switch (b.type) {
    case "document":
      return renderBlocks(b.children, opts);
    case "paragraph":
      return `<p class="mini-text-p">${renderInlines(b.children, typo, sanitize)}</p>`;
    case "heading": {
      const id = b.id ? ` id="${escapeHtml(b.id)}"` : "";
      return `<h${b.level}${id} class="mini-text-h${b.level}">${renderInlines(b.children, typo, sanitize)}</h${b.level}>`;
    }
    case "thematicBreak":
      return `<hr class="mini-text-hr" />`;
    case "codeBlock": {
      const lang = b.language || "";
      const cls = lang ? ` class="language-${escapeHtml(lang)}"` : "";
      const highlighted = lang && opts.highlight !== false && codeHighlighter ? codeHighlighter(b.value, lang) : null;
      return `<pre class="mini-text-pre"><code${cls}>${highlighted ?? escapeHtml(b.value)}</code></pre>`;
    }
    case "htmlBlock":
      return sanitize ? sanitizeHtml(b.value) : b.value;
    case "blockquote":
      return `<blockquote class="mini-text-bq">${renderBlocks(b.children, opts)}</blockquote>`;
    case "list": {
      const tag = b.ordered ? "ol" : "ul";
      const start = b.ordered && b.start !== 1 ? ` start="${b.start}"` : "";
      const tight = b.tight !== false;
      const items = b.children.map(li => renderListItem(li, opts, sanitize, typo, tight)).join("");
      return `<${tag}${start} class="mini-text-list">${items}</${tag}>`;
    }
    case "listItem": {
      const checked = b.checked;
      let cb = "";
      if (checked !== null && checked !== undefined) {
        cb = `<input type="checkbox" ${checked ? "checked" : ""} disabled /> `;
      }
      return `<li class="mini-text-li">${cb}${renderBlocks(b.children, opts)}</li>`;
    }
    case "table": {
      const alignStyle = (a: string | null) => (a ? ` style="text-align:${a}"` : "");
      const headCells = (b.header || []).map((cell, idx) => `<th${alignStyle(b.align[idx] ?? null)}>${renderInlines(cell, typo, sanitize)}</th>`).join("");
      const head = `<thead><tr>${headCells}</tr></thead>`;
      const bodyRows = b.rows.map(row => {
        const cells = row.map((cell, idx) => `<td${alignStyle(b.align[idx] ?? null)}>${renderInlines(cell, typo, sanitize)}</td>`).join("");
        return `<tr>${cells}</tr>`;
      }).join("");
      const body = `<tbody>${bodyRows}</tbody>`;
      return `<table class="mini-text-table">${head}${body}</table>`;
    }
    case "footnoteDef":
      return `<div class="mini-text-footnote" id="fn-${escapeHtml(b.id)}"><sup>${escapeHtml(b.id)}</sup> ${renderBlocks(b.children, opts)}</div>`;
    case "callout":
      return `<div class="mini-text-callout mini-text-callout-${escapeHtml(b.kind)}"><div class="mini-text-callout-title">${escapeHtml(b.kind)}</div>${renderBlocks(b.children, opts)}</div>`;
    case "details":
      return `<details${b.open ? " open" : ""}><summary>${escapeHtml(b.summary)}</summary>${renderBlocks(b.children, opts)}</details>`;
    default:
      return "";
  }
}

function renderListItem(li: ListItemNode, opts: RenderOptions, sanitize: boolean, typo: boolean, tight: boolean = false): string {
  if (li.type !== "listItem") return "";
  const checked = li.checked;
  let cb = "";
  if (checked !== null && checked !== undefined) cb = `<input type="checkbox" ${checked ? "checked" : ""} disabled /> `;
  // All immediate paragraph children of tight list items omit <p>, even
  // when another block (such as a nested list) follows in the same item.
  if (tight) {
    const content = li.children.map(b => b.type === "paragraph"
      ? renderInlines(b.children, typo, sanitize)
      : renderBlock(b, opts, sanitize, typo)).join("\n");
    return `<li class="mini-text-li">${cb}${content}</li>`;
  }
  return `<li class="mini-text-li">${cb}${renderBlocks(li.children, opts)}</li>`;
}

function renderInlines(nodes: InlineNode[], typo: boolean, sanitize: boolean): string {
  return nodes.map(n => renderInline(n, typo, sanitize)).join("");
}

// Percent-encode URLs as CommonMark renderers do: escape whitespace, quotes,
// angle brackets, backslash, backtick, braces, pipe, caret; UTF-8 for the rest.
function encodeHref(url: string): string {
  let out = "";
  for (const ch of url) {
    const cp = ch.codePointAt(0)!;
    if (cp >= 0x21 && cp < 0x7f && !/["<>`{}|^\\[\]]/.test(ch)) { out += ch; continue; }
    out += encodeURIComponent(cp >= 0xd800 && cp <= 0xdfff ? "\ufffd" : ch);
  }
  return out;
}

function urlAttribute(name: "href" | "src", url: string, sanitize: boolean): string {
  return !sanitize || isSafeUrl(url) ? ` ${name}="${escapeHtml(encodeHref(url))}"` : "";
}

function renderInline(n: InlineNode, typo: boolean, sanitize: boolean): string {
  switch (n.type) {
    case "text":
      return escapeHtml(typo ? Typography.apply(n.value) : n.value);
    case "softbreak":
      return "\n";
    case "hardbreak":
      return "<br />\n";
    case "code":
      return `<code class="mini-text-code">${escapeHtml(n.value)}</code>`;
    case "emphasis":
      return `<em>${renderInlines(n.children, typo, sanitize)}</em>`;
    case "strong":
      return `<strong>${renderInlines(n.children, typo, sanitize)}</strong>`;
    case "strikethrough":
      return `<del>${renderInlines(n.children, typo, sanitize)}</del>`;
    case "link":
      return `<a${urlAttribute("href", n.href, sanitize)}${n.title !== undefined ? ` title="${escapeHtml(n.title)}"` : ""}>${renderInlines(n.children, typo, sanitize)}</a>`;
    case "image":
      return `<img${urlAttribute("src", n.src, sanitize)} alt="${escapeHtml(n.alt)}"${n.title !== undefined ? ` title="${escapeHtml(n.title)}"` : ""} />`;
    case "autolink": {
      const display = n.isEmail ? n.href.replace(/^mailto:/, "") : n.href;
      const href = n.isEmail ? `mailto:${display}` : n.href;
      return `<a${urlAttribute("href", href, sanitize)}>${escapeHtml(display)}</a>`;
    }
    case "rawHtml":
      return sanitize ? sanitizeHtml(n.value) : n.value;
    case "superscript":
      return `<sup>${renderInlines(n.children, typo, sanitize)}</sup>`;
    case "subscript":
      return `<sub>${renderInlines(n.children, typo, sanitize)}</sub>`;
    case "highlight":
      return `<mark>${renderInlines(n.children, typo, sanitize)}</mark>`;
    case "footnoteRef":
      return `<sup class="mini-text-fnref"><a href="#fn-${escapeHtml(n.id)}">${escapeHtml(n.label ?? n.id)}</a></sup>`;
    default:
      return "";
  }
}
