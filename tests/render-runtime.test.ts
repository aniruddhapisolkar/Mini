import { describe, it, expect, beforeAll } from "vitest";
import { JSDOM } from "jsdom";
import {
  EventBus, bindEvents, Profiler, serializeNode, serializeToJSON, deserializeFromJSON,
  diffNodes, applyPatches, applyAria, announce, exportRender, cspGuidance, isWebGLAvailable,
} from "../MiniRender/index.js";
import type { RenderNode } from "../MiniRender/core/interfaces.js";

beforeAll(() => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>");
  const g = globalThis as any;
  g.window = dom.window;
  g.document = dom.window.document;
  g.Node = dom.window.Node;
  g.XMLSerializer = dom.window.XMLSerializer;
  Object.defineProperty(g, "navigator", { value: dom.window.navigator, configurable: true });
});

const tree = (): RenderNode => ({
  id: "root", kind: "group", bounds: { x: 0, y: 0, width: 100, height: 50 },
  children: [{ id: "a", kind: "element", bounds: { x: 0, y: 0, width: 10, height: 10 } }],
});

describe("MiniRender runtime services", () => {
  it("dispatches events and unsubscribes", () => {
    const bus = new EventBus();
    const seen: unknown[] = [];
    const off = bus.on("x", p => seen.push(p));
    bus.once("x", p => seen.push(`once:${p}`));
    bus.emit("x", 1);
    off();
    bus.emit("x", 2);
    expect(seen).toEqual([1, "once:1"]);
  });

  it("removes DOM listeners through the disposer", () => {
    const el = document.createElement("div");
    let count = 0;
    const dispose = bindEvents(el, { click: () => { count++; } });
    el.dispatchEvent(new (globalThis as any).window.Event("click"));
    dispose();
    el.dispatchEvent(new (globalThis as any).window.Event("click"));
    expect(count).toBe(1);
  });

  it("profiles named operations", () => {
    const profiler = new Profiler();
    profiler.measure("parse", () => 1 + 1);
    profiler.measure("parse", () => 2 + 2);
    const report = profiler.report();
    expect(report[0]!.label).toBe("parse");
    expect(report[0]!.count).toBe(2);
  });

  it("serializes and deserializes render trees", () => {
    const node = tree();
    node.metadata = { label: "x", fn: () => 1 };
    const json = serializeToJSON(node);
    expect(json).not.toContain("fn");
    const back = deserializeFromJSON(json);
    expect(back.id).toBe("root");
    expect(back.children?.length).toBe(1);
    expect(() => deserializeFromJSON("{}")).toThrow();
  });

  it("diffs and patches incrementally", () => {
    const prev = tree();
    const next = tree();
    next.children![0]!.bounds = { x: 5, y: 5, width: 10, height: 10 };
    next.children!.push({ id: "b", kind: "element" });
    const patches = diffNodes(prev, next);
    expect(patches.length).toBeGreaterThan(0);
    const applied = applyPatches(prev, patches);
    expect(applied).toBe(patches.length);
    expect(prev.children!.length).toBe(2);
    expect(prev.children![0]!.bounds!.x).toBe(5);
    expect(diffNodes(prev, prev)).toEqual([]);
  });

  it("replaces the root in place and removes fields absent from the new root", () => {
    const prev = tree();
    prev.metadata = { label: "old" };
    const next: RenderNode = { id: "replacement", kind: "text" };
    expect(applyPatches(prev, diffNodes(prev, next))).toBe(1);
    expect(prev).toStrictEqual(next);
    expect(diffNodes(prev, next)).toEqual([]);
  });

  it("applies ARIA attributes and announces messages", () => {
    const el = document.createElement("div");
    const dispose = applyAria(el, { role: "img", label: "chart", hidden: false, live: "polite" });
    expect(el.getAttribute("role")).toBe("img");
    expect(el.getAttribute("aria-label")).toBe("chart");
    dispose();
    expect(el.getAttribute("role")).toBeNull();
    announce("done");
    expect(document.getElementById("mini-live-region")?.textContent).toBe("done");
  });

  it("exports render trees to SVG and JSON", async () => {
    expect(await exportRender(tree(), "svg")).toContain("<svg");
    expect(JSON.parse(await exportRender(tree(), "json") as string).id).toBe("root");
    await expect(exportRender(tree(), "png")).rejects.toThrow();
  });

  it("reports CSP guidance and WebGL availability", () => {
    const guidance = cspGuidance();
    expect(guidance.directives["script-src"]).toEqual(["'self'"]);
    expect(guidance.notes.length).toBeGreaterThan(0);
    expect(typeof isWebGLAvailable()).toBe("boolean");
  });
});
