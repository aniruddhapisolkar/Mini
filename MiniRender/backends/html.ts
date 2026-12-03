// MiniRender — HTML backend (Phase 1 minimal, aligned with Cortana's contract)

import type { BackendId, Capability, FontSpec, RenderTarget } from "../core/types.js";
import type { Backend, RenderContext, RenderNode } from "../core/interfaces.js";

export const htmlBackend: Backend = {
  id: "html",
  supports: ["render:html", "measure:intrinsic", "a11y:aria", "a11y:keyboard", "a11y:screenreader"],
  createTarget(container: unknown): RenderTarget {
    return { type: "html", element: container };
  },
  render(node: RenderNode, ctx: RenderContext): void {
    const container = ctx.container.element as HTMLElement;
    const stack = [{ parent: container, node }];
    const visited = new Set<RenderNode>();
    while (stack.length) {
      const { parent, node: current } = stack.pop()!;
      if (visited.has(current)) continue;
      visited.add(current);
      const el = parent.ownerDocument.createElement("div");
      el.setAttribute("data-render-node", current.id);
      el.setAttribute("data-kind", current.kind);
      parent.appendChild(el);
      for (let i = (current.children?.length ?? 0) - 1; i >= 0; i--) stack.push({ parent: el, node: current.children![i]! });
    }
  },
  clear(target: RenderTarget): void {
    (target.element as HTMLElement).innerHTML = "";
  },
  measureText(text: string, font: { family: string; size: number }): { width: number; height: number } {
    const span = document.createElement("span");
    span.style.fontFamily = font.family;
    span.style.fontSize = `${font.size}px`;
    span.style.visibility = "hidden";
    span.style.position = "absolute";
    span.style.whiteSpace = "pre";
    span.textContent = text;
    document.body.appendChild(span);
    const rect = span.getBoundingClientRect();
    document.body.removeChild(span);
    return { width: rect.width, height: rect.height };
  },
  dispose(target: RenderTarget): void {
    (target.element as HTMLElement).innerHTML = "";
  },
};
export default htmlBackend;
export type { BackendId, Capability, FontSpec };
