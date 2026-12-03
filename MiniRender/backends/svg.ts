// MiniRender — SVG backend (Phase 1, Cortana)

import type { Backend, RenderContext, RenderNode } from "../core/interfaces.js";
import type { RenderTarget } from "../core/types.js";
import type { BackendId, Capability, FontSpec, TextMetrics } from "../core/types.js";

export const svgBackend: Backend = {
  id: "svg",
  supports: ["render:svg", "measure:intrinsic", "export:svg", "a11y:aria"],
  createTarget(container: unknown): RenderTarget {
    const svg = typeof document !== "undefined"
      ? document.createElementNS("http://www.w3.org/2000/svg", "svg")
      : ({} as any);
    if (container && typeof (container as any).appendChild === "function") {
      (container as any).appendChild(svg);
    }
    return { type: "svg", element: svg as any };
  },
  render(node: RenderNode, ctx: RenderContext): void {
    const container = ctx.container.element as SVGElement;
    if (!container?.ownerDocument) return;
    const stack = [{ parent: container, node }];
    const visited = new Set<RenderNode>();
    while (stack.length) {
      const { parent, node: current } = stack.pop()!;
      if (visited.has(current)) continue;
      visited.add(current);
      const el = parent.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "g");
      el.setAttribute("data-render-node", current.id);
      el.setAttribute("data-kind", current.kind);
      parent.appendChild(el);
      for (let i = (current.children?.length ?? 0) - 1; i >= 0; i--) stack.push({ parent: el, node: current.children![i]! });
    }
  },
  clear(target: RenderTarget): void {
    const el = target.element as any;
    if (el) {
      while (el.firstChild) el.removeChild(el.firstChild);
    }
  },
  measureText(text: string, font: FontSpec): TextMetrics {
    const width = text.length * font.size * 0.6;
    const height = font.size * 1.2;
    return { width, height, ascent: height * 0.8, descent: height * 0.2, lineHeight: height };
  },
  dispose(target: RenderTarget): void {
    const el = target.element as any;
    if (el && el.parentNode) el.parentNode.removeChild(el);
  },
};

export { svgBackend as default };
