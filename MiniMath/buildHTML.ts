// MiniMath — HTML builder (KaTeX-inspired span-based output)

import type { ParseNode, Expression } from "./nodes.js";
import { greekLower, greekUpper } from "./symbols.js";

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

export function buildHTML(expr: Expression, options: BuildOptions = {}): string {
  const display = options.displayMode ?? false;
  const parts = expr.map(n => renderNode(n, options, display)).join("");
  const cls = display ? "katex-display" : "katex";
  return `<span class="${cls}"><span class="katex-mathml">…</span><span class="katex-html" aria-hidden="true">${parts}</span></span>`;
}

function renderNode(node: any, opts: BuildOptions, display: boolean): string {
  if (!node) return "";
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
    case "bin": return `<span class="mbin">${Array.isArray(node.body) ? renderBody(node.body) : escapeHtml(node.text)}</span>`;
    case "rel": return `<span class="mrel">${Array.isArray(node.body) ? renderBody(node.body) : escapeHtml(node.text)}</span>`;
    case "open": case "close": case "punct": case "inner": {
      const cls = node.type === "open" ? "mopen" : node.type === "close" ? "mclose" : node.type === "punct" ? "mpunct" : "minner";
      return `<span class="${cls}">${Array.isArray(node.body) ? renderBody(node.body) : escapeHtml(node.text ?? "")}</span>`;
    }
    case "genfrac": {
      const num = (node.numerator as Expression).map(n => renderNode(n, opts, display)).join("");
      const den = (node.denominator as Expression).map(n => renderNode(n, opts, display)).join("");
      const bar = node.hasBarLine ? `<span class="frac-line"></span>` : "";
      const left = node.leftDelim ? `<span class="mopen">${escapeHtml(node.leftDelim)}</span>` : "";
      const right = node.rightDelim ? `<span class="mclose">${escapeHtml(node.rightDelim)}</span>` : "";
      return `<span class="mfrac">${left}<span class="vlist"><span class="vlist-t"><span class="vlist-r"><span class="vlist-l"><span class="frac-num">${num}</span><span class="frac-den">${den}</span></span></span></span></span>${bar}${right}</span>`;
    }
    case "binom": {
      const num = (node.numerator as Expression).map(n => renderNode(n, opts, display)).join("");
      const den = (node.denominator as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="mbinom"><span class="vlist"><span class="frac-num">${num}</span><span class="frac-den">${den}</span></span></span>`;
    }
    case "sqrt": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      const idx = node.index ? (node.index as Expression).map(n => renderNode(n, opts, display)).join("") : "";
      // \leftroot / \uproot shifts (amounts are in mu; 1 mu = 1/18 em)
      let idxStyle = "";
      if (idx && node.leftroot !== undefined) idxStyle += `margin-left:${-(node.leftroot as number) / 18}em;`;
      if (idx && node.uproot !== undefined) idxStyle += `vertical-align:${(node.uproot as number) / 18}em;`;
      const idxSpan = idx ? `<span class="sqrt-index"${idxStyle ? ` style="${idxStyle}"` : ""}>${idx}</span>` : "";
      return `<span class="msqrt"><span class="sqrt-sign">√</span>${idxSpan}<span class="sqrt-body">${body}</span></span>`;
    }
    case "supsub": {
      const base = node.base ? renderNode(node.base, opts, display) : "";
      const sup = node.sup ? `<span class="supsub sup">${(node.sup as Expression).map((n: any) => renderNode(n, opts, display)).join("")}</span>` : "";
      const sub = node.sub ? `<span class="supsub sub">${(node.sub as Expression).map((n: any) => renderNode(n, opts, display)).join("")}</span>` : "";
      return `<span class="msupsub">${base}${sup}${sub}</span>`;
    }
    case "accent": {
      const base = renderNode(node.base, opts, display);
      if (node.top) {
        const top = (node.top as any[]).map((n: any) => renderNode(n, opts, display)).join("");
        return `<span class="moverset"><span class="accent-top">${top}</span><span class="accent-body">${base}</span></span>`;
      }
      if (node.bottom) {
        const bottom = (node.bottom as any[]).map((n: any) => renderNode(n, opts, display)).join("");
        return `<span class="munderset"><span class="accent-body">${base}</span><span class="accent-bottom">${bottom}</span></span>`;
      }
      const acc = accentChar(node.label);
      return `<span class="maccent"><span class="accent-body">${base}</span><span class="accent">${acc}</span></span>`;
    }
    case "overline": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="moverline"><span class="overline-line"></span><span class="overline-body">${body}</span></span>`;
    }
    case "underline": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="munderline"><span class="underline-body">${body}</span><span class="underline-line"></span></span>`;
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
      return `<span class="sizing ${cls}">${body}</span>`;
    }
    case "styling": {
      const body = (node.body as Expression).map(n => renderNode(n, opts, display)).join("");
      return `<span class="math-${node.style}">${body}</span>`;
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
          return `<span class="cell" style="text-align:${ta}">${c.map((n: any) => renderNode(n, opts, display)).join("")}</span>`;
        }).join(`<span class="align-sep"></span>`);
        return `<span class="row">${cells}</span>`;
      }).join(`<br/>`);
      const left = node.leftDelim ? `<span class="mopen">${escapeHtml(node.leftDelim)}</span>` : "";
      const right = node.rightDelim ? `<span class="mclose">${escapeHtml(node.rightDelim)}</span>` : "";
      let tbodyStyle = "";
      if (node.arraystretch && node.arraystretch !== 1) tbodyStyle = ` style="line-height:${(1.2 * node.arraystretch).toFixed(3)}"`;
      const cls = node.type === "cases" ? "mcases" : node.type === "matrix" ? "mmatrix" : "marray";
      const sizeCls = node.envName === "smallmatrix" ? ` style="font-size:0.85em;vertical-align:middle"` : "";
      return `<span class="${cls}">${left}<span class="tbody"${node.envName === "smallmatrix" ? sizeCls : tbodyStyle}>${rows}</span>${right}</span>`;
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
      const body = node.body ? (node.body as Expression).map(n => renderNode(n, opts, display)).join("") : escapeHtml(node.name ?? "");
      return `<span class="mop">${escapeHtml(node.name ?? "")}${body}</span>`;
    }
    case "raisebox": {
      const body = Array.isArray(node.body) ? (node.body as Expression).map(n => renderNode(n, opts, display)).join("") : renderNode(node.body, opts, display);
      const amt = node.amount ?? 0;
      const h = node.height;
      const d = node.depth;
      const style = `vertical-align:${amt}em${h !== undefined ? `;height:${h}em` : ""}${d !== undefined ? `;depth:${d}em` : ""}`;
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
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
