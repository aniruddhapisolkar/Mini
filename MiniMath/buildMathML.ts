// MiniMath — MathML builder (basic accessibility output)

import type { ParseNode, Expression } from "./nodes.js";

export function buildMathML(expr: Expression, displayMode = false, latex?: string): string {
  const inner = expr.map(n => mmlNode(n)).join("");
  const tag = "math";
  return `<${tag} xmlns="http://www.w3.org/1998/Math/MathML" display="${displayMode ? "block" : "inline"}"><semantics><mrow>${inner}</mrow><annotation encoding="application/x-tex">${escapeXml(latex ?? "")}</annotation></semantics></${tag}>`;
}

function mmlNode(node: any): string {
  if (!node) return "";
  if (Array.isArray(node)) return `<mrow>${node.map(mmlNode).join("")}</mrow>`;
  const renderBody = (b: unknown): string =>
    Array.isArray(b) ? (b as Expression).map(n => mmlNode(n)).join("") : "";
  switch (node.type) {
    case "ord": case "mathord": case "text":
      if (Array.isArray(node.body)) return `<mrow>${renderBody(node.body)}</mrow>`;
      const tag = node.type === "text" ? "mtext" : /^\d+$/.test(String(node.text)) ? "mn" : "mi";
      return `<${tag}>${escapeXml(String(node.text ?? ""))}</${tag}>`;
    case "operator":
      if (Array.isArray(node.body)) return `<mrow>${renderBody(node.body)}</mrow>`;
      return `<mo>${escapeXml(String(node.text ?? node.name ?? ""))}</mo>`;
    case "bin": case "rel": case "open": case "close": case "punct": case "inner":
      if (Array.isArray(node.body)) return `<mrow>${renderBody(node.body)}</mrow>`;
      return `<mo>${escapeXml(node.text ?? "")}</mo>`;
    case "genfrac": {
      const num = (node.numerator as Expression).map(mmlNode).join("");
      const den = (node.denominator as Expression).map(mmlNode).join("");
      const fraction = `<mfrac${node.hasBarLine ? "" : ' linethickness="0"'}><mrow>${num}</mrow><mrow>${den}</mrow></mfrac>`;
      if (node.leftDelim || node.rightDelim) return `<mrow>${node.leftDelim && node.leftDelim !== "." ? `<mo>${escapeXml(node.leftDelim)}</mo>` : ""}${fraction}${node.rightDelim && node.rightDelim !== "." ? `<mo>${escapeXml(node.rightDelim)}</mo>` : ""}</mrow>`;
      return fraction;
    }
    case "binom": {
      const num = (node.numerator as Expression).map(mmlNode).join("");
      const den = (node.denominator as Expression).map(mmlNode).join("");
      return `<mrow><mo>(</mo><mfrac linethickness="0"><mrow>${num}</mrow><mrow>${den}</mrow></mfrac><mo>)</mo></mrow>`;
    }
    case "sqrt": {
      const body = (node.body as Expression).map(mmlNode).join("");
      if (node.index) {
        const idx = (node.index as Expression).map(mmlNode).join("");
        return `<mroot><mrow>${body}</mrow><mrow>${idx}</mrow></mroot>`;
      }
      return `<msqrt><mrow>${body}</mrow></msqrt>`;
    }
    case "supsub": {
      const base = node.base ? `<mrow>${mmlNode(node.base)}</mrow>` : "<mrow/>";
      if (node.sub && node.sup) {
        const sub = (node.sub as Expression).map(mmlNode).join("");
        const sup = (node.sup as Expression).map(mmlNode).join("");
        return `<msubsup>${base}<mrow>${sub}</mrow><mrow>${sup}</mrow></msubsup>`;
      }
      if (node.sub) {
        const sub = (node.sub as Expression).map(mmlNode).join("");
        return `<msub>${base}<mrow>${sub}</mrow></msub>`;
      }
      if (node.sup) {
        const sup = (node.sup as Expression).map(mmlNode).join("");
        return `<msup>${base}<mrow>${sup}</mrow></msup>`;
      }
      return base;
    }
    case "accent": {
      const base = mmlNode(node.base);
      if (node.top) return `<mover><mrow>${base}</mrow><mrow>${renderBody(node.top)}</mrow></mover>`;
      if (node.bottom) return `<munder><mrow>${base}</mrow><mrow>${renderBody(node.bottom)}</mrow></munder>`;
      const accMap: Record<string, string> = { hat: "̂", vec: "→", bar: "¯", tilde: "̃" };
      return `<mover><mrow>${base}</mrow><mo>${accMap[node.label] ?? "̂"}</mo></mover>`;
    }
    case "overline": {
      const body = (node.body as Expression).map(mmlNode).join("");
      return `<mover><mrow>${body}</mrow><mo>¯</mo></mover>`;
    }
    case "underline": {
      const body = (node.body as Expression).map(mmlNode).join("");
      return `<munder><mrow>${body}</mrow><mo>_</mo></munder>`;
    }
    case "phantom": {
      const body = (node.body as Expression).map(mmlNode).join("");
      return `<mphantom><mrow>${body}</mrow></mphantom>`;
    }
    case "sizing": case "styling": {
      const body = (node.body as Expression).map(mmlNode).join("");
      return `<mrow>${body}</mrow>`;
    }
    case "spacing": return `<mspace width="${(node.width || 0)}em"/>`;
    case "kern": return `<mspace width="${node.dimension || 0}em"/>`;
    case "operatorname": return `<mrow><mo>${escapeXml(node.name ?? "")}</mo>${renderBody(node.body)}</mrow>`;
    case "leftright":
      return `<mrow>${node.left !== "." ? `<mo stretchy="true">${escapeXml(node.left)}</mo>` : ""}${renderBody(node.body)}${node.right !== "." ? `<mo stretchy="true">${escapeXml(node.right)}</mo>` : ""}</mrow>`;
    case "left": case "right": case "middle":
      return node.delim === "." ? "" : `<mo>${escapeXml(node.delim)}</mo>`;
    case "delim": return `<mo>${escapeXml(node.text)}</mo>`;
    case "color": {
      const body = (node.body as Expression).map(mmlNode).join("");
      return `<mstyle mathcolor="${escapeXml(node.color)}"><mrow>${body}</mrow></mstyle>`;
    }
    case "colorbox": case "fcolorbox": {
      const body = (node.body as Expression).map(mmlNode).join("");
      return `<mrow>${body}</mrow>`;
    }
    case "boxed": {
      const body = (node.body as Expression).map(mmlNode).join("");
      return `<mrow>${body}</mrow>`;
    }
    case "enclose": {
      const body = (node.body as Expression).map(mmlNode).join("");
      return `<menclose notation="${escapeXml(node.notation ?? "box")}"><mrow>${body}</mrow></menclose>`;
    }
    case "cancel": {
      const body = (node.body as Expression).map(mmlNode).join("");
      return `<menclose notation="updiagonalstrike"><mrow>${body}</mrow></menclose>`;
    }
    case "includegraphics": {
      return `<mglyph src="${escapeXml(node.src ?? "")}"/>`;
    }
    case "cr": return `<mo linebreak="newline"></mo>`;
    case "environment": case "array": case "matrix": case "cases": case "aligned": {
      const rows = (node.body as Expression[]).map(row => {
        const cells = (Array.isArray(row) ? row : [row]).map(cell => {
          const c = Array.isArray((cell as any).body) ? (cell as any).body : [cell];
          return `<mtd><mrow>${c.map((n: any) => mmlNode(n)).join("")}</mrow></mtd>`;
        }).join("");
        return `<mtr>${cells}</mtr>`;
      }).join("");
      const open = node.leftDelim ? `<mo>${escapeXml(node.leftDelim)}</mo>` : "";
      const close = node.rightDelim ? `<mo>${escapeXml(node.rightDelim)}</mo>` : "";
      return `<mrow>${open}<mtable>${rows}</mtable>${close}</mrow>`;
    }
    case "label":
      return "";
    case "ref":
      return `<mtext>${escapeXml(node.eqref ? "(??)" : "??")}</mtext>`;
    case "sideset": {
      const scripts = (pair: any): string => {
        if (!pair) return "";
        const sup = Array.isArray(pair.sup) ? pair.sup.map(mmlNode).join("") : "";
        const sub = Array.isArray(pair.sub) ? pair.sub.map(mmlNode).join("") : "";
        return `<munderover><mrow></mrow><mrow>${sub}</mrow><mrow>${sup}</mrow></munderover>`;
      };
      return `<mrow>${scripts(node.left)}${mmlNode(node.base)}${scripts(node.right)}</mrow>`;
    }
    case "cd": {
      const rows = (node.body as any[][]).map(row => `<mtr>${row.map(cell => `<mtd>${mmlNode(cell)}</mtd>`).join("")}</mtr>`).join("");
      return `<mtable>${rows}</mtable>`;
    }
    case "cdArrow": {
      const glyphs: Record<string, string> = { right: "→", left: "←", down: "↓", up: "↑", eq: "=", veq: "‖", empty: "" };
      const labels = [node.labelAbove, node.labelBelow, node.labelLeft, node.labelRight]
        .filter((l: unknown) => Array.isArray(l) && l.length)
        .map((l: any) => `<mrow>${l.map(mmlNode).join("")}</mrow>`).join("");
      return `<mrow>${labels}<mo>${escapeXml(glyphs[String(node.kind)] ?? "")}</mo></mrow>`;
    }
    case "group": case "macro": {
      const body = Array.isArray(node.body) ? (node.body as Expression).map(mmlNode).join("") : "";
      return body;
    }
    default: {
      if (node.body && Array.isArray(node.body)) return (node.body as Expression).map(mmlNode).join("");
      return escapeXml(String(node.text ?? node.value ?? ""));
    }
  }
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
