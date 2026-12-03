// MiniMath — HTML builder (KaTeX-inspired span-based output)

import type { ParseNode, Expression } from "./nodes.js";
import { sizeCommands } from "./symbols.js";
import { buildMathML } from "./buildMathML.js";

export interface BuildOptions {
  displayMode?: boolean;
  throwOnError?: boolean;
  errorColor?: string;
  macros?: Record<string, string>;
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

const SIZE_CLASSES: Record<string, string> = {
  tiny: "size1", scriptsize: "size2", footnotesize: "size3", small: "size4",
  normalsize: "size5", large: "size6", Large: "size7", LARGE: "size8", huge: "size9", Huge: "size10",
};

export function buildHTML(expr: Expression, options: BuildOptions = {}, latex?: string): string {
  const display = options.displayMode ?? false;
  if (options.output === "mathml") return buildMathML(expr, display, latex);
  const parts = expr.map(n => renderNode(n, options, display)).join("");
  const cls = display ? "katex-display" : "katex";
  const includeMathML = options.output !== "html";
  const mathml = includeMathML ? `<span class="katex-mathml" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(1px,1px,1px,1px)">${buildMathML(expr, display, latex)}</span>` : "";
  const source = latex === undefined ? "" : ` data-latex="${escapeHtml(latex)}"`;
  const displayStyle = display ? ' style="display:block;text-align:center"' : "";
  return `<span class="${cls}"${source}${displayStyle}>${mathml}<span class="katex-html"${includeMathML ? ' aria-hidden="true"' : ""}>${parts}</span></span>`;
}

function renderNode(node: any, opts: BuildOptions, display: boolean): string {
  if (!node) return "";
  if (Array.isArray(node)) return node.map(n => renderNode(n, opts, display)).join("");
  const renderBody = (b: unknown): string =>
    Array.isArray(b) ? (b as Expression).map(n => renderNode(n, opts, display)).join("") : "";
  switch (node.type) {
    case "ord": case "mathord": case "text": {
      if (Array.isArray(node.body)) {
        const cls = node.type === "text" ? "mord text" : "mord";
        return `<span class="${cls}">${renderBody(node.body)}</span>`;
      }
      const txt = escapeHtml(String(node.text ?? ""));
      const cls = node.type === "text" ? "mord text" : "mord";
      return `<span class="${cls}">${txt}</span>`;
    }
    case "operator": {
      const big = node.big ? "op" : "mop";
      if (Array.isArray(node.body)) return `<span class="${big}">${renderBody(node.body)}</span>`;
      const txt = escapeHtml(String(node.text ?? node.name ?? ""));
      return `<span class="${big}">${txt}</span>`;
    }
    case "bin": return `<span class="mbin" style="margin:0 0.18em">${Array.isArray(node.body) ? renderBody(node.body) : escapeHtml(node.text)}</span>`;
    case "rel": return `<span class="mrel" style="margin:0 0.22em">${Array.isArray(node.body) ? renderBody(node.body) : escapeHtml(node.text)}</span>`;
    case "open": case "close": case "punct": case "inner": {
      const cls = node.type === "open" ? "mopen" : node.type === "close" ? "mclose" : node.type === "punct" ? "mpunct" : "minner";
      return `<span class="${cls}">${Array.isArray(node.body) ? renderBody(node.body) : escapeHtml(node.text ?? "")}</span>`;
    }
    case "genfrac": {
      const num = (node.numerator as Expression).map(n => renderNode(n, opts, display)).join("");
      const den = (node.denominator as Expression).map(n => renderNode(n, opts, display)).join("");
      const bar = node.hasBarLine ? `<span class="frac-line" style="display:block;border-top:1px solid currentColor"></span>` : "";
      const left = node.leftDelim ? `<span class="mopen">${escapeHtml(node.leftDelim)}</span>` : "";
      const right = node.rightDelim ? `<span class="mclose">${escapeHtml(node.rightDelim)}</span>` : "";
      return `<span class="mfrac" style="display:inline-flex;align-items:center;vertical-align:middle">${left}<span class="vlist" style="display:inline-flex;flex-direction:column;text-align:center;font-size:0.85em;padding:0 0.15em"><span class="frac-num">${num}</span>${bar}<span class="frac-den">${den}</span></span>${right}</span>`;
    }
    case "binom": {
      const num = (node.numerator as Expression).map(n => renderNode(n, opts, display)).join("");
      const den = (node.denominator as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="mbinom" style="display:inline-flex;align-items:center;vertical-align:middle"><span class="mopen" style="font-size:1.5em">(</span><span class="vlist" style="display:inline-flex;flex-direction:column;text-align:center;font-size:0.85em"><span class="frac-num">${num}</span><span class="frac-den">${den}</span></span><span class="mclose" style="font-size:1.5em">)</span></span>`;
    }
    case "sqrt": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      const idx = node.index ? (node.index as Expression).map(n => renderNode(n, opts, display)).join("") : "";
      // \leftroot / \uproot shifts (amounts are in mu; 1 mu = 1/18 em)
      let idxStyle = "";
      if (idx && node.leftroot !== undefined) idxStyle += `margin-left:${-(node.leftroot as number) / 18}em;`;
      if (idx && node.uproot !== undefined) idxStyle += `vertical-align:${(node.uproot as number) / 18}em;`;
      const idxSpan = idx ? `<span class="sqrt-index"${idxStyle ? ` style="${idxStyle}"` : ""}>${idx}</span>` : "";
      return `<span class="msqrt" style="display:inline-flex;align-items:baseline">${idxSpan}<span class="sqrt-sign">√</span><span class="sqrt-body" style="border-top:1px solid currentColor">${body}</span></span>`;
    }
    case "supsub": {
      const base = node.base ? renderNode(node.base, opts, display) : "";
      const sup = node.sup ? renderBody(node.sup) : "";
      const sub = node.sub ? renderBody(node.sub) : "";
      const scripts = node.sup && node.sub
        ? `<span style="display:inline-flex;flex-direction:column;vertical-align:middle;font-size:0.7em"><span class="supsub sup">${sup}</span><span class="supsub sub">${sub}</span></span>`
        : node.sup ? `<sup class="supsub sup">${sup}</sup>` : node.sub ? `<sub class="supsub sub">${sub}</sub>` : "";
      return `<span class="msupsub">${base}${scripts}</span>`;
    }
    case "accent": {
      const base = renderNode(node.base, opts, display);
      if (node.top) {
        const top = (node.top as any[]).map((n: any) => renderNode(n, opts, display)).join("");
        return `<span class="moverset" style="display:inline-flex;flex-direction:column;align-items:center;vertical-align:middle"><span class="accent-top" style="font-size:0.7em">${top}</span><span class="accent-body">${base}</span></span>`;
      }
      if (node.bottom) {
        const bottom = (node.bottom as any[]).map((n: any) => renderNode(n, opts, display)).join("");
        return `<span class="munderset" style="display:inline-flex;flex-direction:column;align-items:center;vertical-align:middle"><span class="accent-body">${base}</span><span class="accent-bottom" style="font-size:0.7em">${bottom}</span></span>`;
      }
      const acc = accentChar(node.label);
      return `<span class="maccent" style="position:relative;display:inline-block"><span class="accent-body">${base}</span><span class="accent" style="position:absolute;left:50%;top:-0.5em;transform:translateX(-50%)">${acc}</span></span>`;
    }
    case "overline": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="moverline" style="text-decoration:overline"><span class="overline-body">${body}</span></span>`;
    }
    case "underline": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="munderline" style="text-decoration:underline"><span class="underline-body">${body}</span></span>`;
    }
    case "overbrace": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="moverbrace">${body}<span class="brace">⏞</span></span>`;
    }
    case "underbrace": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="munderbrace">${body}<span class="brace">⏟</span></span>`;
    }
    case "phantom": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="mphantom" style="visibility:hidden">${body}</span>`;
    }
    case "sizing": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      const cls = SIZE_CLASSES[node.size] ?? "";
      return `<span class="sizing ${cls}" style="font-size:${sizeCommands[node.size] ?? 1}em">${body}</span>`;
    }
    case "styling": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      const fontStyles: Record<string, string> = { roman: "font-style:normal",mathrm: "font-style:normal", bold: "font-weight:bold", mathbf: "font-weight:bold", italic: "font-style:italic", sans: "font-family:sans-serif", mono: "font-family:monospace", caligraphic: "font-family:cursive", script: "font-family:cursive" };
      return `<span class="math-${escapeHtml(node.style)}" style="${fontStyles[node.style] ?? ""}">${body}</span>`;
    }
    case "spacing": {
      if (node.width === Infinity) return `<span class="mspace hfill"></span>`;
      const em = (node.width as number) * 1; // em units approx
      return `<span class="mspace" style="margin-right:${em}em"></span>`;
    }
    case "kern": {
      const v = node.dimension ?? 0;
      return `<span class="mkern" style="margin-right:${v}em"></span>`;
    }
    case "color": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span style="color:${escapeHtml(node.color)}">${body}</span>`;
    }
    case "boxed": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="mboxed" style="border:1px solid currentColor;padding:0 0.25em">${body}</span>`;
    }
    case "colorbox": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="mcolorbox" style="background:${escapeHtml(node.color)};padding:0 0.25em">${body}</span>`;
    }
    case "sout": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span style="text-decoration:line-through">${body}</span>`;
    }
    case "fcolorbox": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="mfcolorbox" style="border:1px solid ${escapeHtml(node.border)};background:${escapeHtml(node.bg)};padding:0 0.25em">${body}</span>`;
    }
    case "rule": {
      return `<span class="rule" style="display:inline-block;width:${node.width}em;height:${node.height}em;vertical-align:${node.shift ?? 0}em;background:currentColor"></span>`;
    }
    case "cr": return `<br/>`;
    case "multicolumn": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="mord multicolumn" data-cols="${Number(node.span) || 1}">${body}</span>`;
    }
    case "multirow": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="mord multirow" data-rows="${Number(node.rows) || 1}">${body}</span>`;
    }
    case "includegraphics": {
      const src = escapeHtml(node.src ?? "");
      const imgOpts: Record<string, string> = node.imgOpts ?? {};
      let style = "max-width:100%";
      if (imgOpts.width) style += `;width:${escapeHtml(imgOpts.width)}`;
      if (imgOpts.height) style += `;height:${escapeHtml(imgOpts.height)}`;
      else if (imgOpts.totalheight) style += `;height:${escapeHtml(imgOpts.totalheight)}`;
      const alt = imgOpts.alt ? ` alt="${escapeHtml(imgOpts.alt)}"` : "";
      return `<img src="${src}"${alt} class="minicgraphics" data-opts="${escapeHtml(node.opts ?? "")}" style="${style}" />`;
    }
    case "reflectbox": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span style="display:inline-block;transform:scaleX(-1)">${body}</span>`;
    }
    case "lap": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      const side = node.side;
      const margin = side === "l" ? "margin-left:-100%" : side === "r" ? "margin-right:-100%" : "";
      return `<span class="mlap" style="${margin}">${body}</span>`;
    }
    case "href": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<a href="${escapeHtml(node.href)}" class="mhref">${body}</a>`;
    }
    // colorbox handled above
    case "html": {
      const body = Array.isArray(node.body) ? (node.body as Expression).map(n => renderNode(n, opts, display)).join("") : "";
      const meta = node.meta || {};
      const cls = meta.kind === "htmlClass" ? ` class="${escapeHtml(meta.arg)}"` : "";
      const id = meta.kind === "htmlId" ? ` id="${escapeHtml(meta.arg)}"` : "";
      const style = meta.kind === "htmlStyle" ? ` style="${escapeHtml(meta.arg)}"` : "";
      return `<span${cls}${id}${style}>${body}</span>`;
    }
    case "hline": return `<span class="hline" style="display:block;border-bottom:1px ${node.dashed ? "dashed" : "solid"} currentColor;margin:0.15em 0;width:100%"></span>`;
    case "tag": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="tag">${body}</span>`;
    }
    case "environment": case "array": case "matrix": case "cases": case "aligned": {
      const rows = (node.body as Expression[]).map(row => {
        const cells = (Array.isArray(row) ? row : [row]).map((cell, ci) => {
          const c = Array.isArray((cell as any).body) ? (cell as any).body : [cell];
          let alignChar = (node.colAlign && node.colAlign[ci]) ? String(node.colAlign[ci]) : "c";
          // \multicolumn overrides the column alignment
          const mc = (c as any[]).find(n => n && n.type === "multicolumn");
          if (mc && mc.align) alignChar = String(mc.align[0] ?? alignChar);
          const ta = alignChar === "l" ? "left" : alignChar === "r" ? "right" : "center";
          return `<span class="cell" style="display:table-cell;padding:0 0.25em;text-align:${ta}">${c.map((n: any) => renderNode(n, opts, display)).join("")}</span>`;
        }).join("");
        return `<span class="row" style="display:table-row">${cells}</span>`;
      }).join("");
      const left = node.leftDelim ? `<span class="mopen">${escapeHtml(node.leftDelim)}</span>` : "";
      const right = node.rightDelim ? `<span class="mclose">${escapeHtml(node.rightDelim)}</span>` : "";
      const cls = node.type === "cases" ? "mcases" : node.type === "matrix" ? "mmatrix" : "marray";
      const tableStyle = node.envName === "subarray" ? "font-size:0.7em;" : node.envName === "smallmatrix" ? "font-size:0.85em;" : node.arraystretch && node.arraystretch !== 1 ? `line-height:${(1.2 * node.arraystretch).toFixed(3)};` : "";
      return `<span class="${cls}" style="display:inline-flex;align-items:center;vertical-align:middle">${left}<span class="tbody" style="display:inline-table;${tableStyle}">${rows}</span>${right}</span>`;
    }
    case "leftright": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      const leftD = node.left === "." ? "" : escapeHtml(node.left);
      const rightD = node.right === "." ? "" : escapeHtml(node.right);
      const sz = node.size ?? 1;
      // Stretch delimiter via scaleY around center for better visual matching
      const scale = Math.max(1, sz);
      return `<span class="mleft-right"><span class="mopen" style="display:inline-block;transform:scaleY(${scale});transform-origin:center;vertical-align:middle">${leftD}</span><span class="mleftright-body">${body}</span><span class="mclose" style="display:inline-block;transform:scaleY(${scale});transform-origin:center;vertical-align:middle">${rightD}</span></span>`;
    }
    case "left": return `<span class="mopen delim-size">${escapeHtml(node.delim === "." ? "" : node.delim)}</span>`;
    case "right": return `<span class="mclose delim-size">${escapeHtml(node.delim === "." ? "" : node.delim)}</span>`;
    case "middle": { const sz = (node as any).size ?? 1; return `<span class="mrel delim-size" style="font-size:${sz}em;vertical-align:middle">${escapeHtml(node.delim === "." ? "" : node.delim)}</span>`; }
    case "delim": return `<span class="delim" style="font-size:${node.size ?? 1}em">${escapeHtml(node.text)}</span>`;
    case "not": {
      const body = renderNode(node.body, opts, display);
      return `<span class="mnot">${body}<span class="not-line">/</span></span>`;
    }
    case "cancel": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="mcancel">${body}</span>`;
    }
    case "enclose": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="menclose" style="border:1px solid currentColor;padding:0 0.1em">${body}</span>`;
    }
    case "operatorname": {
      const body = node.body ? (node.body as Expression).map(n => renderNode(n, opts, display)).join("") : "";
      return `<span class="mop">${escapeHtml(node.name ?? "")}${body}</span>`;
    }
    case "raisebox": {
      const body = Array.isArray(node.body) ? (node.body as Expression).map(n => renderNode(n, opts, display)).join("") : renderNode(node.body, opts, display);
      const amt = node.amount ?? 0;
      const h = node.height;
      const d = node.depth;
      // explicit [height] / [depth] args size the box; depth extends it below the baseline
      const style = `vertical-align:${amt}em${h !== undefined ? `;height:${h}em;line-height:${h}em` : ""}${d !== undefined ? `;padding-bottom:${d}em` : ""}`;
      return `<span class="mraisebox" style="${style}">${body}</span>`;
    }
    case "vcenter": case "smash": case "hbox": {
      const body = Array.isArray(node.body) ? (node.body as Expression).map(n => renderNode(n, opts, display)).join("") : renderNode(node.body, opts, display);
      if (node.type === "smash" && node.part) {
        // \smash[t]: zero height; \smash[b]: zero depth (approximated via CSS)
        const style = node.part === "t" ? "display:inline-block;height:0" : "display:inline-block;height:0;vertical-align:bottom";
        return `<span class="msmash msmash-${node.part}" style="${style}">${body}</span>`;
      }
      return `<span class="${node.type}">${body}</span>`;
    }
    case "group": {
      const body = Array.isArray(node.body) ? (node.body as Expression).map(n => renderNode(n, opts, display)).join("") : "";
      // body may be in node.children? handle
      if (node.children) return (node.children as any[]).map((n: any) => renderNode(n, opts, display)).join("");
      return body;
    }
    case "label":
      return "";
    case "ref":
      return `<span class="mref">${escapeHtml(node.eqref ? "(??)" : "??")}</span>`;
    case "sideset": {
      const render = (arr: unknown): string => (Array.isArray(arr) ? (arr as Expression).map(n => renderNode(n, opts, display)).join("") : "");
      const side = (pair: any): string => {
        if (!pair || (!pair.sub && !pair.sup)) return "";
        return `<span class="msideset-scripts" style="display:inline-flex;flex-direction:column;justify-content:center;font-size:0.7em;line-height:1.1;vertical-align:middle">`
          + `<span style="min-height:1em">${render(pair.sup)}</span><span style="min-height:1em">${render(pair.sub)}</span></span>`;
      };
      const base = renderNode(node.base as any, opts, display);
      return `<span class="msideset" style="display:inline-flex;align-items:center">${side(node.left)}<span>${base}</span>${side(node.right)}</span>`;
    }
    case "cd": {
      const rows = (node.body as any[][]).map(row =>
        `<span class="cd-row" style="display:table-row">${row.map(cell =>
          `<span class="cd-cell" style="display:table-cell;padding:0 0.35em;vertical-align:middle;text-align:center">${renderNode(cell, opts, display)}</span>`).join("")}</span>`).join("");
      return `<span class="mcd" style="display:inline-table">${rows}</span>`;
    }
    case "cdArrow": {
      const glyphs: Record<string, string> = { right: "⟶", left: "⟵", down: "↓", up: "↑", eq: "═", veq: "║", empty: "" };
      const glyph = glyphs[String(node.kind)] ?? "";
      const render = (arr: unknown): string => (Array.isArray(arr) ? (arr as Expression).map(n => renderNode(n, opts, display)).join("") : "");
      const vertical = node.kind === "down" || node.kind === "up" || node.kind === "veq";
      if (vertical) {
        return `<span class="cd-arrow" style="display:inline-flex;align-items:center">${render(node.labelLeft)}<span>${glyph}</span>${render(node.labelRight)}</span>`;
      }
      return `<span class="cd-arrow" style="display:inline-flex;flex-direction:column;align-items:center">${render(node.labelAbove)}<span>${glyph}</span>${render(node.labelBelow)}</span>`;
    }
    case "macro": {
      const body = Array.isArray(node.body) ? (node.body as Expression).map(n => renderNode(n, opts, display)).join("") : "";
      return body;
    }
    default: {
      if (node.body && Array.isArray(node.body)) {
        return (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      }
      return escapeHtml(String(node.text ?? node.value ?? ""));
    }
  }
}

function accentChar(label: string): string {
  const map: Record<string, string> = {
    hat: "̂", check: "̌", tilde: "̃", acute: "́", grave: "̀",
    dot: "̇", ddot: "̈", bar: "̄", breve: "̆", vec: "⃗",
    widehat: "̂", widetilde: "̃",
    overrightarrow: "→", overleftarrow: "←", overleftrightarrow: "↔",
    overparen: "⏜", underparen: "⏝",
    underleftrightarrow: "↔", overleftharpoon: "↼", overrightharpoon: "⇀",
    overgroup: "⏞", undergroup: "⏟", Overrightarrow: "⇒",
    overbracket: "⌈", underbracket: "⌊", overlinesegment: "‾", underlinesegment: "_",
    widecheck: "ˇ", utilde: "˜", mathring: "˚", dddot: "...", ddddot: "....",
    textcircled: "◯",
  };
  return map[label] ?? "̂";
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
