// MiniDiagram — interactions, accessibility and viewport virtualization for
// rendered diagrams. Works on the SVG produced by renderSVG: nodes are groups
// with data-node-id, edges are groups with data-from and data-to.

export interface DiagramInteractionOptions {
  /** Wheel zoom. Default: true. */
  zoom?: boolean;
  /** Drag the background to pan. Default: true. */
  pan?: boolean;
  /** Drag nodes to move them. Default: true. */
  drag?: boolean;
  /** Click a node to select it. Default: true. */
  select?: boolean;
  onNodeClick?: (id: string, event: MouseEvent) => void;
  onNodeHover?: (id: string | null, event: MouseEvent) => void;
  onSelect?: (ids: string[]) => void;
  onViewChange?: (view: { x: number; y: number; scale: number }) => void;
  /** Hide nodes outside the viewport once the graph has more than this many nodes. Default: 400. */
  virtualizeAbove?: number;
}

interface View { x: number; y: number; scale: number }

function viewBoxOf(svg: SVGSVGElement): { x: number; y: number; w: number; h: number } {
  const vb = svg.getAttribute("viewBox");
  if (!vb) {
    const w = Number(svg.getAttribute("width") ?? 300);
    const h = Number(svg.getAttribute("height") ?? 200);
    return { x: 0, y: 0, w, h };
  }
  const [x, y, w, h] = vb.split(/[\s,]+/).map(Number);
  return { x: x ?? 0, y: y ?? 0, w: w ?? 300, h: h ?? 200 };
}

function setViewBox(svg: SVGSVGElement, view: View): void {
  const base = (svg as any).__miniBase ?? viewBoxOf(svg);
  (svg as any).__miniBase = base;
  const w = base.w / view.scale;
  const h = base.h / view.scale;
  svg.setAttribute("viewBox", `${base.x + view.x} ${base.y + view.y} ${w} ${h}`);
}

/** Attach interactions and return a disposer that removes every listener. */
export function attachDiagramInteractions(svg: SVGSVGElement, options: DiagramInteractionOptions = {}): () => void {
  const view: View = { x: 0, y: 0, scale: 1 };
  const selected = new Set<string>();
  const disposers: Array<() => void> = [];
  const on = <K extends keyof SVGElementEventMap>(type: K, handler: (ev: SVGElementEventMap[K]) => void) => {
    svg.addEventListener(type, handler as EventListener);
    disposers.push(() => svg.removeEventListener(type, handler as EventListener));
  };
  const nodes = (): SVGGElement[] => Array.from(svg.querySelectorAll<SVGGElement>("g[data-node-id]"));
  const notify = () => options.onViewChange?.({ ...view });

  const cull = () => {
    const threshold = options.virtualizeAbove ?? 400;
    const list = nodes();
    if (list.length <= threshold) return;
    const vb = viewBoxOf(svg);
    for (const node of list) {
      const box = node.getBBox?.();
      if (!box) continue;
      const visible = box.x + box.width >= vb.x && box.x <= vb.x + vb.w && box.y + box.height >= vb.y && box.y <= vb.y + vb.h;
      node.style.display = visible ? "" : "none";
    }
  };

  if (options.zoom !== false) {
    on("wheel", (ev) => {
      ev.preventDefault();
      const factor = (ev as WheelEvent).deltaY < 0 ? 1.1 : 1 / 1.1;
      const next = Math.min(8, Math.max(0.2, view.scale * factor));
      const ratio = next / view.scale;
      // keep the pointer position fixed while zooming
      const rect = svg.getBoundingClientRect();
      const px = ((ev as WheelEvent).clientX - rect.left) / Math.max(1, rect.width);
      const py = ((ev as WheelEvent).clientY - rect.top) / Math.max(1, rect.height);
      const vb = viewBoxOf(svg);
      view.x += (vb.w - vb.w / ratio) * px;
      view.y += (vb.h - vb.h / ratio) * py;
      view.scale = next;
      setViewBox(svg, view);
      cull();
      notify();
    });
  }

  let panning: { x: number; y: number } | null = null;
  let dragging: { node: SVGGElement; x: number; y: number; dx: number; dy: number } | null = null;

  if (options.pan !== false) {
    on("pointerdown", (ev) => {
      const target = ev.target as Element;
      if (target.closest("g[data-node-id]")) return;
      panning = { x: (ev as PointerEvent).clientX, y: (ev as PointerEvent).clientY };
    });
    on("pointermove", (ev) => {
      if (dragging) {
        const e = ev as PointerEvent;
        const vb = viewBoxOf(svg);
        const rect = svg.getBoundingClientRect();
        const nx = dragging.dx + ((e.clientX - dragging.x) / Math.max(1, rect.width)) * vb.w;
        const ny = dragging.dy + ((e.clientY - dragging.y) / Math.max(1, rect.height)) * vb.h;
        dragging.node.setAttribute("transform", `translate(${nx} ${ny})`);
        return;
      }
      if (!panning) return;
      const e = ev as PointerEvent;
      const vb = viewBoxOf(svg);
      const rect = svg.getBoundingClientRect();
      view.x -= ((e.clientX - panning.x) / Math.max(1, rect.width)) * vb.w;
      view.y -= ((e.clientY - panning.y) / Math.max(1, rect.height)) * vb.h;
      panning = { x: e.clientX, y: e.clientY };
      setViewBox(svg, view);
      cull();
      notify();
    });
    on("pointerup", () => { panning = null; dragging = null; });
  }

  for (const node of nodes()) {
    const id = node.getAttribute("data-node-id") ?? "";
    const click = (ev: Event) => {
      if (options.select !== false) {
        if (selected.has(id)) selected.delete(id); else selected.add(id);
        for (const n of nodes()) {
          const nid = n.getAttribute("data-node-id") ?? "";
          n.setAttribute("aria-pressed", selected.has(nid) ? "true" : "false");
          n.style.opacity = selected.size && !selected.has(nid) ? "0.5" : "";
        }
        options.onSelect?.([...selected]);
      }
      options.onNodeClick?.(id, ev as MouseEvent);
    };
    const hover = (ev: Event) => options.onNodeHover?.(id, ev as MouseEvent);
    const leave = (ev: Event) => options.onNodeHover?.(null, ev as MouseEvent);
    const keydown = (ev: Event) => {
      const key = (ev as KeyboardEvent).key;
      if (key === "Enter" || key === " ") { ev.preventDefault(); click(ev); }
    };
    const down = (ev: Event) => {
      if (options.drag === false) return;
      const e = ev as PointerEvent;
      const current = node.getAttribute("transform") ?? "";
      const match = /translate\(([-\d.]+)[ ,]+([-\d.]+)\)/.exec(current);
      dragging = { node, x: e.clientX, y: e.clientY, dx: Number(match?.[1] ?? 0), dy: Number(match?.[2] ?? 0) };
      e.stopPropagation();
    };
    node.addEventListener("click", click);
    node.addEventListener("pointerenter", hover);
    node.addEventListener("pointerleave", leave);
    node.addEventListener("keydown", keydown);
    node.addEventListener("pointerdown", down);
    disposers.push(() => {
      node.removeEventListener("click", click);
      node.removeEventListener("pointerenter", hover);
      node.removeEventListener("pointerleave", leave);
      node.removeEventListener("keydown", keydown);
      node.removeEventListener("pointerdown", down);
    });
  }

  cull();
  return () => { for (const dispose of disposers) dispose(); };
}

/** Mark every node group as a keyboard-reachable button with a label. */
export function applyDiagramAria(svg: SVGSVGElement): void {
  for (const node of Array.from(svg.querySelectorAll<SVGGElement>("g[data-node-id]"))) {
    const label = node.getAttribute("data-label") ?? node.getAttribute("data-node-id") ?? "node";
    node.setAttribute("role", "button");
    node.setAttribute("tabindex", "0");
    node.setAttribute("aria-label", label);
    node.setAttribute("aria-pressed", "false");
  }
}

// ---------- edge routing ----------

export interface RoutePoint { x: number; y: number }
export interface Obstacle { x: number; y: number; w: number; h: number }

function segmentHitsBox(a: RoutePoint, b: RoutePoint, box: Obstacle): boolean {
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  return !(maxX < box.x || minX > box.x + box.w || maxY < box.y || minY > box.y + box.h);
}

/**
 * Route a straight edge around obstacles: when the direct segment crosses a
 * box, bend through the free corridor above or below it.
 */
export function routeEdge(from: RoutePoint, to: RoutePoint, obstacles: Obstacle[]): RoutePoint[] {
  const blocked = obstacles.filter(o => segmentHitsBox(from, to, o));
  if (!blocked.length) return [from, to];
  const top = Math.min(...blocked.map(o => o.y));
  const bottom = Math.max(...blocked.map(o => o.y + o.h));
  const midX = (from.x + to.x) / 2;
  // choose the corridor that keeps the path shortest
  const viaTop = Math.abs(from.y - top) + Math.abs(to.y - top);
  const viaBottom = Math.abs(from.y - bottom) + Math.abs(to.y - bottom);
  const y = viaTop <= viaBottom ? top - 12 : bottom + 12;
  return [from, { x: midX, y: from.y }, { x: midX, y }, { x: to.x, y }, to];
}

export function pointsToAttribute(points: RoutePoint[]): string {
  return points.map(p => `${p.x},${p.y}`).join(" ");
}
