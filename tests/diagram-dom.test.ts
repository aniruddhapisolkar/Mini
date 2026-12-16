import { describe, it, expect, beforeAll } from "vitest";
import { JSDOM } from "jsdom";
import { parseDiagram, renderSVG, registerShape, routeEdge, pointsToAttribute, diagramModule } from "../MiniDiagram/index.js";
import { attachDiagramInteractions, applyDiagramAria } from "../MiniDiagram/interact.js";

beforeAll(() => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.Node = dom.window.Node;
  Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
});

function svgFor(source: string): SVGSVGElement {
  const host = document.createElement("div");
  host.innerHTML = renderSVG(parseDiagram(source));
  document.body.appendChild(host);
  return host.querySelector("svg")!;
}

describe("MiniDiagram interactions and routing", () => {
  it("wraps nodes and edges in addressable groups", () => {
    const svg = svgFor("graph TD\n  A[Start] --> B[End]");
    expect(svg.querySelectorAll("g[data-node-id]").length).toBe(2);
    expect(svg.querySelectorAll("g[data-from]").length).toBe(1);
  });

  it("marks nodes as keyboard-reachable buttons", () => {
    const svg = svgFor("graph TD\n  A --> B");
    applyDiagramAria(svg);
    const node = svg.querySelector("g[data-node-id]")!;
    expect(node.getAttribute("role")).toBe("button");
    expect(node.getAttribute("tabindex")).toBe("0");
    expect(node.getAttribute("aria-label")).toBe("A");
  });

  it("selects nodes on click and reports them", () => {
    const svg = svgFor("graph TD\n  A --> B");
    const selected: string[][] = [];
    const dispose = attachDiagramInteractions(svg, { onSelect: ids => selected.push(ids) });
    const node = svg.querySelector("g[data-node-id]") as SVGGElement;
    node.dispatchEvent(new (globalThis as any).window.Event("click", { bubbles: true }));
    expect(selected).toEqual([["A"]]);
    expect(node.getAttribute("aria-pressed")).toBe("true");
    dispose();
    node.dispatchEvent(new (globalThis as any).window.Event("click", { bubbles: true }));
    expect(selected.length).toBe(1);
  });

  it("zooms with the wheel and reports the view", () => {
    const svg = svgFor("graph TD\n  A --> B");
    const views: unknown[] = [];
    attachDiagramInteractions(svg, { onViewChange: v => views.push(v) });
    svg.dispatchEvent(new (globalThis as any).window.WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true }));
    expect(views.length).toBe(1);
    expect((views[0] as any).scale).toBeGreaterThan(1);
  });

  it("routes edges around obstacles", () => {
    const points = routeEdge({ x: 0, y: 50 }, { x: 200, y: 50 }, [{ x: 80, y: 30, w: 40, h: 40 }]);
    expect(points.length).toBeGreaterThan(2);
    expect(pointsToAttribute(points)).toContain(",");
    expect(routeEdge({ x: 0, y: 0 }, { x: 10, y: 0 }, []).length).toBe(2);
  });

  it("parses C4 relations without turning them into elements", () => {
    const model = parseDiagram('C4Context\n  Person(user, "User", "A person")\n  System(sys, "System", "Does things")\n  Rel(user, sys, "Uses")') as any;
    expect(model.extra.data.elements).toHaveLength(2);
    expect(model.extra.data.links).toEqual([{ from: "user", to: "sys", label: "Uses" }]);
  });

  it("escapes quotes in node attributes", () => {
    const svg = renderSVG(parseDiagram('graph TD\n  A["x" data-injected="1"]'));
    expect(svg).not.toContain('data-injected="1"');
    expect(svg).toContain('data-label="&quot;x&quot; data-injected=&quot;1&quot;"');
  });

  it("keeps node dragging when background panning is disabled", () => {
    const model = parseDiagram("graph TD\n  A --> B");
    const host = document.createElement("div");
    host.innerHTML = renderSVG(model);
    document.body.appendChild(host);
    const svg = host.querySelector("svg")!;
    const node = svg.querySelector("g[data-node-id]") as SVGGElement;
    const MouseEventCtor = (globalThis as any).window.MouseEvent;
    const dispose = attachDiagramInteractions(svg, { pan: false });
    node.dispatchEvent(new MouseEventCtor("pointerdown", { clientX: 10, clientY: 10, bubbles: true }));
    node.dispatchEvent(new MouseEventCtor("pointermove", { clientX: 30, clientY: 10, bubbles: true }));
    expect(node.getAttribute("transform")).toMatch(/^translate\(/);
    dispose();
  });

  it("keeps interactions working after an update", () => {
    const host = document.createElement("div");
    const { handle } = diagramModule.render(diagramModule.parse("graph TD\n  A --> B"), { container: { element: host } } as any);
    handle.update("graph TD\n  A --> C");
    const node = host.querySelector("g[data-node-id]") as SVGGElement;
    expect(node.getAttribute("role")).toBe("button");
    node.dispatchEvent(new (globalThis as any).window.Event("click", { bubbles: true }));
    expect(node.getAttribute("aria-pressed")).toBe("true");
  });

  it("uses registered custom shapes", () => {
    registerShape("tag", n => `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="12" data-custom="1"/>`);
    const model = parseDiagram("graph TD\n  A[[Tag]]");
    model.nodes[0]!.shape = "tag";
    const svg = renderSVG(model);
    expect(svg).toContain('data-custom="1"');
  });
});
